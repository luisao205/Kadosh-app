"use strict";

// ChordPro used by Kadosh keeps chords and lyrics in one string. These helpers
// compare the two independently without accepting a lossy client-side claim.
// Mirrors the accepted Kadosh chord tokens, including diminished/half-diminished
// notation and slash basses. Section labels such as [Verso] do not match.
const CHORD = /^[A-G](?:#|b)?(?:m(?!aj)|maj|min|dim|aug|sus|add|M|ø|°)?(?:\d{0,2})?(?:[#b]?\d{0,2})?(?:\([^\)\]\r\n]*\))?(?:\/[A-G](?:#|b)?)?$/i;
const DIRECTIVE = /^\{[^\r\n]*\}$/;
// Kadosh uses whole-line slash markers for repetitions. They are presentation
// structure, not lyric text, and must remain unchanged for limited editors.
const REPETITION = /^\/{2,}[^\r\n]*\/{2,}$/;

const normalize = (value) => String(value || "").replace(/\r\n?/g, "\n").trimEnd();
const bracketToken = /\[([^\]\r\n]+)\]/g;
const isChord = (token) => CHORD.test(String(token || "").trim());

const parseLine = (line) => {
  const chords = [];
  let text = "";
  let structure = "";
  let offset = 0;
  bracketToken.lastIndex = 0;
  let match;
  while ((match = bracketToken.exec(line))) {
    const before = line.slice(offset, match.index);
    text += before;
    structure += before ? "T" : "";
    const token = match[1].trim();
    if (isChord(token)) {
      chords.push(token.replace(/\s+/g, ""));
      structure += "C";
    } else {
      text += match[0];
      structure += `B:${token}`;
    }
    offset = match.index + match[0].length;
  }
  const tail = line.slice(offset);
  text += tail;
  structure += tail ? "T" : "";
  const trimmed = line.trim();
  const isHashSection = trimmed.startsWith("#");
  const isBracketSection = /^\[[^\]\[]+\]$/.test(trimmed) && !isChord(trimmed.slice(1, -1).trim());
  const isSection = isHashSection || isBracketSection ? trimmed : null;
  const isDirective = DIRECTIVE.test(trimmed);
  const isCue = (trimmed.startsWith("(") && trimmed.endsWith(")")) || (isDirective && /^\{cue:/i.test(trimmed));
  const isRepetition = REPETITION.test(trimmed) || /^\s*(\/{2,})\s*$/.test(trimmed);
  const isSlideBreak = /^-{2,3}$/.test(trimmed);
  const isBlank = trimmed === "";
  const isStructural = Boolean(isSection || isDirective || isCue || isRepetition || isSlideBreak || isBlank);

  return {
    raw: line,
    trimmed,
    text,
    chords,
    structure,
    directive: isDirective ? trimmed : null,
    cue: isCue ? trimmed : null,
    section: isSection,
    repetition: isRepetition ? trimmed : null,
    slideBreak: isSlideBreak ? trimmed : null,
    isBlank,
    isStructural
  };
};

const analyseChordPro = (value) => normalize(value).split("\n").map(parseLine);

const stable = (value) => JSON.stringify(value);

const lyricsSignature = (value) => stable(analyseChordPro(value).map(({ text }) => text));
const chordSignature = (value) => stable(analyseChordPro(value).map(({ chords, structure, directive, section, repetition }) => ({ chords, structure, directive, section, repetition })));

const canEditChordsOnly = (before, after) => lyricsSignature(before) === lyricsSignature(after);
const canEditLyricsOnly = (before, after) => chordSignature(before) === chordSignature(after);

/**
 * Classifies exact changes between before and after versions of a ChordPro song.
 * Evaluates changes across:
 * - Lyrics (lyric words/syllables inside content lines) -> requires 'songs.editLyrics'
 * - Chords (chord names, placements, transpositions) -> requires 'songs.editChords'
 * - Structure (sections, cues, repetitions, ordering, duplication, slide breaks) -> requires 'songs.editStructure'
 */
function classifySongContentChange(before, after) {
  const normBefore = normalize(before);
  const normAfter = normalize(after);

  if (normBefore === normAfter) {
    return {
      changesLyrics: false,
      changesChords: false,
      changesStructure: false,
      requiredPermissions: [],
      isNoOp: true
    };
  }

  const parsedBefore = analyseChordPro(normBefore);
  const parsedAfter = analyseChordPro(normAfter);

  // Check if structural layout is identical (same line count and same structural markers on every line)
  const sameLayout = parsedBefore.length === parsedAfter.length &&
    parsedBefore.every((bLine, i) => {
      const aLine = parsedAfter[i];
      if (bLine.isStructural !== aLine.isStructural) return false;
      if (bLine.isStructural) {
        return bLine.section === aLine.section &&
               bLine.directive === aLine.directive &&
               bLine.cue === aLine.cue &&
               bLine.repetition === aLine.repetition &&
               bLine.slideBreak === aLine.slideBreak &&
               bLine.isBlank === aLine.isBlank;
      }
      return true;
    });

  if (sameLayout) {
    let changesLyrics = false;
    let changesChords = false;

    for (let i = 0; i < parsedBefore.length; i++) {
      const b = parsedBefore[i];
      const a = parsedAfter[i];
      if (!b.isStructural) {
        if (b.text !== a.text) {
          changesLyrics = true;
        }
        if (b.chords.join(" ") !== a.chords.join(" ") || b.structure !== a.structure) {
          changesChords = true;
        }
      }
    }

    const requiredPermissions = [];
    if (changesLyrics) requiredPermissions.push("songs.editLyrics");
    if (changesChords) requiredPermissions.push("songs.editChords");

    return {
      changesLyrics,
      changesChords,
      changesStructure: false,
      requiredPermissions,
      isNoOp: requiredPermissions.length === 0
    };
  }

  // Structural layout changed (sections added/removed/reordered, cues added/removed, line count changed)
  const changesStructure = true;
  let changesLyrics = false;
  let changesChords = false;

  const contentBefore = parsedBefore.filter((l) => !l.isStructural);
  const contentAfter = parsedAfter.filter((l) => !l.isStructural);

  // Index of before content lines by lyric text
  const beforeTextMap = new Map();
  for (const line of contentBefore) {
    if (!beforeTextMap.has(line.text)) {
      beforeTextMap.set(line.text, []);
    }
    beforeTextMap.get(line.text).push(line);
  }

  for (const aLine of contentAfter) {
    const matchingTextLines = beforeTextMap.get(aLine.text);
    if (!matchingTextLines || matchingTextLines.length === 0) {
      // This line has new or altered lyric text not present in before
      changesLyrics = true;
    } else {
      // The lyric text exists in before. Did the chords on this line change?
      const exactMatch = matchingTextLines.some(
        (bLine) => bLine.chords.join(" ") === aLine.chords.join(" ") && bLine.structure === aLine.structure
      );
      if (!exactMatch) {
        changesChords = true;
      }
    }
  }

  const requiredPermissions = [];
  if (changesLyrics) requiredPermissions.push("songs.editLyrics");
  if (changesChords) requiredPermissions.push("songs.editChords");
  if (changesStructure) requiredPermissions.push("songs.editStructure");

  return {
    changesLyrics,
    changesChords,
    changesStructure,
    requiredPermissions,
    isNoOp: false
  };
}

const canEditStructureOnly = (before, after) => {
  const result = classifySongContentChange(before, after);
  return !result.changesLyrics && !result.changesChords;
};

const getSongContentChange = (before, after) => {
  const result = classifySongContentChange(before, after);
  return {
    changesLyrics: result.changesLyrics,
    changesChords: result.changesChords,
    requiredPermissions: result.requiredPermissions,
    isNoOp: result.isNoOp
  };
};

const hasRequiredSongContentPermissions = (requiredPermissions, checkFn) => (
  requiredPermissions.every((permission) => checkFn(permission) === true)
);

module.exports = {
  analyseChordPro,
  lyricsSignature,
  chordSignature,
  canEditChordsOnly,
  canEditLyricsOnly,
  canEditStructureOnly,
  classifySongContentChange,
  getSongContentChange,
  hasRequiredSongContentPermissions
};
