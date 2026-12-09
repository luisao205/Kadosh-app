/**
 * KADOSH Studio Parser & Musical Utilities
 * Phase 3.1: Visual Song Studio Engine
 * Provides section categorization, diatonic chords calculation,
 * slide parsing, and lossless letraRaw manipulation.
 */

import { normalizarNota, transponerNota } from './musicCore.js';
import { parsearCancion, getSectionPages, isSongSectionTitle, REPEAT_MARKER_REGEX } from './songParser.js';

export const NOTAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SECTION_STYLES = {
  intro: {
    id: 'intro',
    label: 'Intro',
    colorName: 'slate',
    bg: 'bg-slate-500/15',
    text: 'text-slate-300',
    border: 'border-slate-500/30',
    badge: 'bg-slate-600 text-white',
    ring: 'focus:ring-slate-400'
  },
  verso: {
    id: 'verso',
    label: 'Verso',
    colorName: 'sky',
    bg: 'bg-sky-500/15',
    text: 'text-sky-300',
    border: 'border-sky-500/30',
    badge: 'bg-sky-600 text-white',
    ring: 'focus:ring-sky-400'
  },
  'pre-coro': {
    id: 'pre-coro',
    label: 'Pre-Coro',
    colorName: 'violet',
    bg: 'bg-violet-500/15',
    text: 'text-violet-300',
    border: 'border-violet-500/30',
    badge: 'bg-violet-600 text-white',
    ring: 'focus:ring-violet-400'
  },
  coro: {
    id: 'coro',
    label: 'Coro',
    colorName: 'amber',
    bg: 'bg-amber-500/15',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    badge: 'bg-amber-500 text-zinc-950 font-black',
    ring: 'focus:ring-amber-400'
  },
  puente: {
    id: 'puente',
    label: 'Puente',
    colorName: 'emerald',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-500/30',
    badge: 'bg-emerald-600 text-white',
    ring: 'focus:ring-emerald-400'
  },
  instrumental: {
    id: 'instrumental',
    label: 'Instrumental',
    colorName: 'cyan',
    bg: 'bg-cyan-500/15',
    text: 'text-cyan-300',
    border: 'border-cyan-500/30',
    badge: 'bg-cyan-600 text-zinc-950 font-black',
    ring: 'focus:ring-cyan-400'
  },
  final: {
    id: 'final',
    label: 'Final',
    colorName: 'rose',
    bg: 'bg-rose-500/15',
    text: 'text-rose-300',
    border: 'border-rose-500/30',
    badge: 'bg-rose-600 text-white',
    ring: 'focus:ring-rose-400'
  },
  espontaneo: {
    id: 'espontaneo',
    label: 'Espontáneo',
    colorName: 'fuchsia',
    bg: 'bg-fuchsia-500/15',
    text: 'text-fuchsia-300',
    border: 'border-fuchsia-500/30',
    badge: 'bg-fuchsia-600 text-white',
    ring: 'focus:ring-fuchsia-400'
  },
  otro: {
    id: 'otro',
    label: 'Sección',
    colorName: 'zinc',
    bg: 'bg-zinc-500/15',
    text: 'text-zinc-300',
    border: 'border-zinc-500/30',
    badge: 'bg-zinc-600 text-white',
    ring: 'focus:ring-zinc-400'
  }
};

/**
 * Detects section classification and styling metadata
 */
export const detectSectionMeta = (title = '') => {
  const clean = String(title || '').trim().toLowerCase();
  let type = 'otro';

  if (/^intro/i.test(clean)) type = 'intro';
  else if (/^pre[\s-]?(?:coro|chorus)/i.test(clean)) type = 'pre-coro';
  else if (/^(?:verso|verse|estrofa)/i.test(clean)) type = 'verso';
  else if (/^(?:coro|chorus|refr)/i.test(clean)) type = 'coro';
  else if (/^(?:puente|bridge)/i.test(clean)) type = 'puente';
  else if (/^(?:instrumental|interludio|interlude|solo)/i.test(clean)) type = 'instrumental';
  else if (/^(?:final|outro|coda)/i.test(clean)) type = 'final';
  else if (/^(?:espont|ministr)/i.test(clean)) type = 'espontaneo';

  const style = SECTION_STYLES[type] || SECTION_STYLES.otro;
  const numMatch = clean.match(/\d+/);
  const number = numMatch ? parseInt(numMatch[0], 10) : null;

  return { type, number, style };
};

/**
 * Computes diatonic chords for a given tonality (I, ii, iii, IV, V, vi, vii°)
 * plus common worship slash chords.
 */
export const getDiatonicChords = (key = 'C') => {
  const normalizedRoot = normalizarNota(key) || 'C';
  const rootIndex = NOTAS.indexOf(normalizedRoot);
  if (rootIndex === -1) return [];

  // Major diatonic steps: I (0), ii (2), iii (4), IV (5), V (7), vi (9), vii° (11)
  const steps = [
    { degree: 'I', semitones: 0, quality: '', role: 'Tónica' },
    { degree: 'ii', semitones: 2, quality: 'm', role: 'Super-tónica' },
    { degree: 'iii', semitones: 4, quality: 'm', role: 'Mediante' },
    { degree: 'IV', semitones: 5, quality: '', role: 'Sub-dominante' },
    { degree: 'V', semitones: 7, quality: '', role: 'Dominante' },
    { degree: 'vi', semitones: 9, quality: 'm', role: 'Relativa menor' },
    { degree: 'vii°', semitones: 11, quality: 'dim', role: 'Sensible' },
  ];

  const diatonic = steps.map(s => {
    const noteIndex = (rootIndex + s.semitones) % 12;
    const note = NOTAS[noteIndex];
    const chord = `${note}${s.quality}`;
    return {
      chord,
      degree: s.degree,
      role: s.role,
      isDiatonic: true
    };
  });

  // Common worship slash chords
  // V/vii (e.g. G/B when in C)
  const dominantNote = NOTAS[(rootIndex + 7) % 12];
  const seventhNote = NOTAS[(rootIndex + 11) % 12];
  const slash1 = `${dominantNote}/${seventhNote}`;

  // IV/vi (e.g. F/A when in C)
  const subdominantNote = NOTAS[(rootIndex + 5) % 12];
  const sixthNote = NOTAS[(rootIndex + 9) % 12];
  const slash2 = `${subdominantNote}/${sixthNote}`;

  // I/iii (e.g. C/E when in C)
  const thirdNote = NOTAS[(rootIndex + 4) % 12];
  const slash3 = `${normalizedRoot}/${thirdNote}`;

  const slashChords = [
    { chord: slash1, degree: 'V/vii', role: 'Inversión dominante', isDiatonic: false },
    { chord: slash2, degree: 'IV/vi', role: 'Inversión subdominante', isDiatonic: false },
    { chord: slash3, degree: 'I/iii', role: 'Inversión tónica', isDiatonic: false },
    { chord: `${dominantNote}sus4`, degree: 'Vsus4', role: 'Suspensión', isDiatonic: false },
  ];

  return [...diatonic, ...slashChords];
};

/**
 * Transposes all [Chord] tokens in a raw lyrics string by N semitones.
 */
export const transposeLetraRaw = (letraRaw = '', semitones = 0) => {
  if (!letraRaw || semitones === 0) return letraRaw;
  return letraRaw.replace(/\[([^\]]+)\]/g, (match, chord) => {
    const trimmed = chord.trim();
    // Do not transpose if it looks like a section header enclosed in brackets e.g. [Coro]
    if (isSongSectionTitle(trimmed)) return match;
    const transposed = transponerNota(trimmed, semitones);
    return `[${transposed}]`;
  });
};

/**
 * Strips chord tokens, section headers, cues, and repetition markers to return clean lyrics.
 */
export const cleanLyricsOnly = (text = '') => {
  return String(text || '')
    .split('\n')
    .filter(line => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (trimmed.startsWith('#')) return false;
      if (trimmed.startsWith('{cue:') && trimmed.endsWith('}')) return false;
      if (REPEAT_MARKER_REGEX.test(trimmed)) return false;
      const bracketMatch = trimmed.match(/^\[(.*?)\]$/);
      if (bracketMatch && isSongSectionTitle(bracketMatch[1])) return false;
      return true;
    })
    .join('\n')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
};

/**
 * Splits letraRaw into structured studio sections preserving all metadata and raw text.
 */
export const parseStudioSections = (letraRaw = '') => {
  if (!letraRaw || !letraRaw.trim()) return [];

  const parsed = parsearCancion(letraRaw);
  return parsed.map((sec, index) => {
    const meta = detectSectionMeta(sec.titulo);
    const pages = getSectionPages(sec);
    
    // Count chords in this section
    let chordCount = 0;
    (sec.items || []).forEach(item => {
      if (item.type === 'lyrics') {
        (item.line || []).forEach(palabra => {
          (palabra || []).forEach(silaba => {
            if (silaba.acorde && silaba.acorde.trim()) chordCount += 1;
          });
        });
      }
    });

    // Extract cue text if any
    const cueItem = (sec.items || []).find(item => item.type === 'cue');
    const cueText = cueItem ? cueItem.text : '';

    return {
      index,
      title: sec.titulo || `Sección ${index + 1}`,
      meta,
      repeatCount: sec.repeatCount || 1,
      repetition: sec.repetition === true,
      cueText,
      chordCount,
      slideCount: pages.length,
      pages,
      section: sec,
      // Plain text extracted from section lines
      plainText: (sec.lineas || [])
        .map(line => line.map(w => w.map(s => s.texto === '\u00A0' ? '' : s.texto).join('')).join(' ').trim())
        .filter(Boolean)
        .join('\n')
    };
  });
};

/**
 * Appends a new section to letraRaw
 */
export const appendSectionToLetraRaw = (letraRaw = '', sectionTitle = 'Verso') => {
  const cleanTitle = sectionTitle.replace(/^#\s*/, '').trim();
  const current = String(letraRaw || '').trim();
  const addition = `# ${cleanTitle}\n`;
  if (!current) return addition;
  return `${current}\n\n${addition}`;
};

/**
 * Replaces, inserts or removes a chord at a specific line / word / syllable in letraRaw.
 * Operates SURGICALLY on the exact character sequence without re-serializing,
 * without touching other lines or sections, and without adding or removing any whitespace or newlines.
 */
export const setChordAtPosition = (letraRaw = '', sectionIndex = 0, lineIndex = 0, wordIndex = 0, syllableIndex = 0, newChord = '') => {
  if (!letraRaw) return letraRaw;
  const regex = /^(?=#\s*[^\r\n]+)/m;
  const rawParts = letraRaw.split(regex);
  const blocks = rawParts.filter(p => p.trim().length > 0);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  let currentLyricsIndex = -1;
  let targetLineIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) continue;
    if (/^\{cue:\s*.*?\s*\}$/i.test(trimmed)) continue;
    if (/^(\/{2,})$/.test(trimmed)) continue;

    currentLyricsIndex++;
    if (currentLyricsIndex === lineIndex) {
      targetLineIdx = i;
      break;
    }
  }

  if (targetLineIdx === -1) return letraRaw;

  const targetLine = rawLines[targetLineIdx];
  const tokens = targetLine.match(/(\[[^\]]+\]|[^\s[]+|\s+)/g) || [];
  const words = [];
  let currentWord = [];
  let currentChord = '';
  let leadingWhitespace = '';

  tokens.forEach((token) => {
    if (token.startsWith('[') && token.endsWith(']')) {
      if (currentChord) {
        currentWord.push({ acorde: currentChord, texto: '\u00A0' });
      }
      currentChord = token.slice(1, -1);
    } else if (token.trim() === '') {
      if (currentChord) {
        currentWord.push({ acorde: currentChord, texto: '\u00A0' });
        currentChord = '';
      }
      if (currentWord.length > 0) {
        words.push({ syllables: currentWord, trailingSpace: token });
        currentWord = [];
      } else if (words.length > 0) {
        words[words.length - 1].trailingSpace += token;
      } else {
        leadingWhitespace += token;
      }
    } else {
      currentWord.push({ acorde: currentChord, texto: token });
      currentChord = '';
    }
  });

  if (currentWord.length > 0) {
    if (currentChord) {
      currentWord.push({ acorde: currentChord, texto: '\u00A0' });
    }
    words.push({ syllables: currentWord, trailingSpace: '' });
  } else if (currentChord) {
    words.push({ syllables: [{ acorde: currentChord, texto: '\u00A0' }], trailingSpace: '' });
  }

  if (words[wordIndex] && words[wordIndex].syllables[syllableIndex]) {
    words[wordIndex].syllables[syllableIndex].acorde = newChord ? String(newChord).trim() : '';
  }

  let reconstructedLine = leadingWhitespace;
  words.forEach((w) => {
    w.syllables.forEach((s) => {
      const chordStr = s.acorde ? `[${s.acorde}]` : '';
      const textStr = (s.texto === '\u00A0' || !s.texto) ? '' : s.texto;
      reconstructedLine += chordStr + textStr;
    });
    reconstructedLine += w.trailingSpace;
  });

  rawLines[targetLineIdx] = reconstructedLine;
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Inserts a slide break (\n\n) after a specific lyric line in a section,
 * or appends a new slide with default text if at the end of the section.
 */
export const insertSlideBreakInSection = (letraRaw = '', sectionIndex = 0, splitAfterLyricLineIndex = 0) => {
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return { updatedLetraRaw: letraRaw, success: false, previousLetraRaw: letraRaw };

  const rawLines = blocks[sectionIndex].split('\n');
  let lyricLineCount = -1;
  let targetLineIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || /^\{cue:\s*.*?\s*\}$/i.test(trimmed) || /^(\/{2,})$/.test(trimmed)) {
      continue;
    }
    lyricLineCount++;
    if (lyricLineCount === splitAfterLyricLineIndex) {
      targetLineIdx = i;
      break;
    }
  }

  if (targetLineIdx !== -1 && targetLineIdx < rawLines.length - 1) {
    // Check if subsequent lyric line exists to form the second slide
    const hasFollowingLyric = rawLines.slice(targetLineIdx + 1).some(l => l.trim() && !l.trim().startsWith('#'));
    if (hasFollowingLyric) {
      rawLines.splice(targetLineIdx + 1, 0, '');
      blocks[sectionIndex] = rawLines.join('\n');
      return {
        updatedLetraRaw: blocks.join(''),
        success: true,
        previousLetraRaw: letraRaw
      };
    }
  }

  // If at the end or single line, append a non-empty slide line so getSectionPages creates a new slide
  const trimmedBlock = blocks[sectionIndex].trimEnd();
  blocks[sectionIndex] = `${trimmedBlock}\n\nNueva línea de diapositiva\n\n`;
  return {
    updatedLetraRaw: blocks.join(''),
    success: true,
    previousLetraRaw: letraRaw
  };
};

/**
 * Inserts a rehearsal cue ({cue: text}) into a specific section right below the header.
 */
export const insertCueInSection = (letraRaw = '', sectionIndex = 0, cueText = '') => {
  if (!cueText || !cueText.trim()) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  const cleanCue = cueText.trim().replace(/^\{cue:\s*/i, '').replace(/\}$/, '');
  const cueLine = `{cue: ${cleanCue}}`;

  let insertAt = 1;
  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (trimmed.startsWith('#')) {
      insertAt = i + 1;
    } else if (trimmed === '//' || trimmed === '///') {
      insertAt = i + 1;
      break;
    } else if (trimmed) {
      break;
    }
  }

  rawLines.splice(insertAt, 0, cueLine);
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Removes a specific cue or any cue from a section without altering lyrics or chords.
 */
export const removeCueFromSection = (letraRaw = '', sectionIndex = 0, cueText = '') => {
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const cleanCue = cueText ? cueText.trim().toLowerCase() : '';
  const rawLines = blocks[sectionIndex].split('\n');

  const filtered = rawLines.filter(line => {
    const match = line.trim().match(/^\{cue:\s*(.*?)\s*\}$/i);
    if (!match) return true;
    if (!cleanCue) return false;
    return match[1].trim().toLowerCase() !== cleanCue;
  });

  blocks[sectionIndex] = filtered.join('\n');
  return blocks.join('');
};

/**
 * Splits letraRaw into raw section blocks preserving all original characters and formatting.
 */
export const splitRawSectionBlocks = (letraRaw = '') => {
  if (!letraRaw) return [];
  const regex = /^(?=#\s*[^\r\n]+)/m;
  const rawParts = letraRaw.split(regex);
  return rawParts.filter(p => p.trim().length > 0);
};

/**
 * Duplicates a section in letraRaw with independent copy title and preserves all chords/lyrics/cues.
 */
export const duplicateSectionInLetraRaw = (letraRaw = '', sectionIndex = 0) => {
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;
  const original = blocks[sectionIndex];
  const duplicate = original.replace(/^#\s*([^\r\n]+)/, (m, title) => `# ${title.trim()} (2da vuelta)`);
  const normalizedOrig = original.endsWith('\n\n') ? original : (original.endsWith('\n') ? `${original}\n` : `${original}\n\n`);
  const normalizedDup = duplicate.endsWith('\n\n') ? duplicate : `${duplicate}\n\n`;
  blocks[sectionIndex] = normalizedOrig;
  blocks.splice(sectionIndex + 1, 0, normalizedDup);
  return blocks.join('').trimEnd() + '\n';
};

/**
 * Deletes a single section from letraRaw and returns the deleted block for Undo capability.
 */
export const deleteSectionFromLetraRaw = (letraRaw = '', sectionIndex = 0) => {
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return { updatedLetraRaw: letraRaw, deletedBlock: null, deletedIndex: -1, deletedTitle: '' };
  
  const titleMatch = blocks[sectionIndex].match(/^#\s*([^\r\n]+)/);
  const deletedTitle = titleMatch ? titleMatch[1].trim() : `Sección ${sectionIndex + 1}`;
  const [deletedBlock] = blocks.splice(sectionIndex, 1);

  return {
    updatedLetraRaw: blocks.map(b => b.trimEnd() + '\n\n').join('').trimEnd() + '\n',
    deletedBlock,
    deletedIndex: sectionIndex,
    deletedTitle
  };
};

/**
 * Reorders a section from fromIndex to toIndex in letraRaw.
 */
export const reorderSectionInLetraRaw = (letraRaw = '', fromIndex = 0, toIndex = 0) => {
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[fromIndex] || toIndex < 0 || toIndex >= blocks.length) return letraRaw;
  const [item] = blocks.splice(fromIndex, 1);
  blocks.splice(toIndex, 0, item);
  return blocks.map(b => b.trimEnd() + '\n\n').join('').trimEnd() + '\n';
};

/**
 * Restores a previously deleted section block into letraRaw at a specific index (Undo).
 */
export const restoreDeletedSectionInLetraRaw = (letraRaw = '', deletedBlock = '', atIndex = 0) => {
  if (!deletedBlock) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  const insertIndex = Math.max(0, Math.min(blocks.length, atIndex));
  blocks.splice(insertIndex, 0, deletedBlock.trimEnd() + '\n\n');
  return blocks.map(b => b.trimEnd() + '\n\n').join('').trimEnd() + '\n';
};

/**
 * Detects if a raw line is an instrumental chord line (contains chords and no lyrics).
 */
export const isInstrumentalLine = (line = '') => {
  const trimmed = String(line || '').trim();
  if (!trimmed || trimmed.startsWith('#')) return false;
  if (/^\{cue:\s*.*?\s*\}$/i.test(trimmed)) return false;
  if (/^(\/{2,})$/.test(trimmed)) return false;
  if (trimmed === '---') return false;

  const hasChords = /\[[^\]]+\]/.test(trimmed);
  if (!hasChords) return false;

  const textWithoutChords = trimmed.replace(/\[[^\]]+\]/g, '').replace(/[\s\u00A0]/g, '');
  return textWithoutChords.length === 0;
};

/**
 * Extracts chord strings from an instrumental line.
 * e.g. "[D] [E] [A] [A/G#] [F#m]" -> ["D", "E", "A", "A/G#", "F#m"]
 */
export const extractChordsFromLine = (line = '') => {
  const matches = String(line || '').matchAll(/\[([^\]]+)\]/g);
  return Array.from(matches, m => m[1].trim()).filter(Boolean);
};

/**
 * Formats an array of chords into a canonical ChordPro instrumental line.
 * e.g. ["D", "E", "A"] -> "[D] [E] [A]"
 */
export const formatInstrumentalLine = (chords = []) => {
  const clean = chords.map(c => String(c || '').trim()).filter(Boolean);
  if (!clean.length) return '';
  return clean.map(c => `[${c}]`).join(' ');
};

/**
 * Inserts a chord into an instrumental line at chordIndex.
 * Operates surgically without touching other lines or sections.
 */
export const insertInstrumentalChord = (letraRaw = '', sectionIndex = 0, lineIndex = 0, chordIndex = 0, newChord = '') => {
  if (!letraRaw || !newChord || !newChord.trim()) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  let currentLyricsIndex = -1;
  let targetLineIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || /^\{cue:\s*.*?\s*\}$/i.test(trimmed) || /^(\/{2,})$/.test(trimmed) || trimmed === '---') {
      continue;
    }
    currentLyricsIndex++;
    if (currentLyricsIndex === lineIndex) {
      targetLineIdx = i;
      break;
    }
  }

  if (targetLineIdx === -1) return letraRaw;

  const targetLine = rawLines[targetLineIdx];
  const chords = extractChordsFromLine(targetLine);
  const cleanChord = newChord.trim();
  const clampedIdx = Math.max(0, Math.min(chords.length, chordIndex));
  chords.splice(clampedIdx, 0, cleanChord);

  rawLines[targetLineIdx] = formatInstrumentalLine(chords);
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Replaces an existing chord in an instrumental line at chordIndex.
 */
export const updateInstrumentalChord = (letraRaw = '', sectionIndex = 0, lineIndex = 0, chordIndex = 0, nextChord = '') => {
  if (!letraRaw) return letraRaw;
  if (!nextChord || !nextChord.trim()) {
    return deleteInstrumentalChord(letraRaw, sectionIndex, lineIndex, chordIndex);
  }

  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  let currentLyricsIndex = -1;
  let targetLineIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || /^\{cue:\s*.*?\s*\}$/i.test(trimmed) || /^(\/{2,})$/.test(trimmed) || trimmed === '---') {
      continue;
    }
    currentLyricsIndex++;
    if (currentLyricsIndex === lineIndex) {
      targetLineIdx = i;
      break;
    }
  }

  if (targetLineIdx === -1) return letraRaw;

  const targetLine = rawLines[targetLineIdx];
  const chords = extractChordsFromLine(targetLine);
  if (chordIndex < 0 || chordIndex >= chords.length) return letraRaw;

  chords[chordIndex] = nextChord.trim();
  rawLines[targetLineIdx] = formatInstrumentalLine(chords);
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Deletes an existing chord in an instrumental line at chordIndex.
 */
export const deleteInstrumentalChord = (letraRaw = '', sectionIndex = 0, lineIndex = 0, chordIndex = 0) => {
  if (!letraRaw) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  let currentLyricsIndex = -1;
  let targetLineIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || /^\{cue:\s*.*?\s*\}$/i.test(trimmed) || /^(\/{2,})$/.test(trimmed) || trimmed === '---') {
      continue;
    }
    currentLyricsIndex++;
    if (currentLyricsIndex === lineIndex) {
      targetLineIdx = i;
      break;
    }
  }

  if (targetLineIdx === -1) return letraRaw;

  const targetLine = rawLines[targetLineIdx];
  const chords = extractChordsFromLine(targetLine);
  if (chordIndex < 0 || chordIndex >= chords.length) return letraRaw;

  chords.splice(chordIndex, 1);
  if (chords.length === 0) {
    rawLines.splice(targetLineIdx, 1);
  } else {
    rawLines[targetLineIdx] = formatInstrumentalLine(chords);
  }

  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Moves an existing chord one position to the left or right in an instrumental line.
 */
export const moveInstrumentalChord = (letraRaw = '', sectionIndex = 0, lineIndex = 0, chordIndex = 0, direction = 'left') => {
  if (!letraRaw) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  let currentLyricsIndex = -1;
  let targetLineIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || /^\{cue:\s*.*?\s*\}$/i.test(trimmed) || /^(\/{2,})$/.test(trimmed) || trimmed === '---') {
      continue;
    }
    currentLyricsIndex++;
    if (currentLyricsIndex === lineIndex) {
      targetLineIdx = i;
      break;
    }
  }

  if (targetLineIdx === -1) return letraRaw;

  const targetLine = rawLines[targetLineIdx];
  const chords = extractChordsFromLine(targetLine);
  const targetPos = direction === 'left' ? chordIndex - 1 : chordIndex + 1;
  if (targetPos < 0 || targetPos >= chords.length || chordIndex < 0 || chordIndex >= chords.length) {
    return letraRaw;
  }

  const [chordToMove] = chords.splice(chordIndex, 1);
  chords.splice(targetPos, 0, chordToMove);

  rawLines[targetLineIdx] = formatInstrumentalLine(chords);
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Adds the first chord to an empty section (or section with cues only).
 */
export const addFirstInstrumentalChordToSection = (letraRaw = '', sectionIndex = 0, firstChord = 'C') => {
  if (!letraRaw || !firstChord || !firstChord.trim()) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  const chordLine = `[${firstChord.trim()}]`;

  // Find insertion point: after header and cues
  let insertAt = 1;
  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (trimmed.startsWith('#')) {
      insertAt = i + 1;
    } else if (/^\{cue:\s*.*?\s*\}$/i.test(trimmed) || /^(\/{2,})$/.test(trimmed)) {
      insertAt = i + 1;
    } else if (trimmed) {
      break;
    }
  }

  rawLines.splice(insertAt, 0, chordLine);
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};

/**
 * Appends a new instrumental line to a section.
 */
export const addInstrumentalLineToSection = (letraRaw = '', sectionIndex = 0, initialChord = 'C') => {
  if (!letraRaw) return letraRaw;
  const blocks = splitRawSectionBlocks(letraRaw);
  if (!blocks[sectionIndex]) return letraRaw;

  const rawLines = blocks[sectionIndex].split('\n');
  const chordLine = initialChord && initialChord.trim() ? `[${initialChord.trim()}]` : '[C]';

  let lastContentIdx = rawLines.length - 1;
  while (lastContentIdx >= 0 && !rawLines[lastContentIdx].trim()) {
    lastContentIdx--;
  }

  rawLines.splice(lastContentIdx + 1, 0, chordLine);
  blocks[sectionIndex] = rawLines.join('\n');
  return blocks.join('');
};
