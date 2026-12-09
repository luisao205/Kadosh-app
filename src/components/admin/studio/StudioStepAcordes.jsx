import { useState, useMemo, useEffect } from 'react';
import {
  Music,
  ArrowLeft,
  ArrowRight,
  X,
  Trash2,
  Sparkles,
  Check,
  Plus,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Sliders
} from 'lucide-react';
import {
  getDiatonicChords,
  transposeLetraRaw,
  setChordAtPosition,
  insertInstrumentalChord,
  updateInstrumentalChord,
  deleteInstrumentalChord,
  moveInstrumentalChord,
  addFirstInstrumentalChordToSection,
  addInstrumentalLineToSection
} from '../../../utils/studioParser';
import { transponerNota } from '../../../utils/musicCore';
import PermissionLockNotice from './PermissionLockNotice';

const ROOT_NOTES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const QUICK_MODIFIERS = ['m', '7', 'maj7', 'sus4', 'add9', '/', '#', 'b'];

/**
 * Checks if a parsed lyric line contains only chords and non-breaking whitespace.
 */
const isLineInstrumental = (lineWords) => {
  if (!Array.isArray(lineWords) || !lineWords.length) return false;
  let hasChord = false;
  let hasText = false;
  for (const palabra of lineWords) {
    if (!Array.isArray(palabra)) continue;
    for (const silaba of palabra) {
      if (silaba.acorde && silaba.acorde.trim()) {
        hasChord = true;
      }
      const clean = (silaba.texto || '').replace(/[\s\u00A0]/g, '');
      if (clean.length > 0) {
        hasText = true;
      }
    }
  }
  return hasChord && !hasText;
};

/**
 * Extracts chords array from a parsed instrumental line.
 */
const getChordsFromInstrumentalLine = (lineWords) => {
  const chords = [];
  if (!Array.isArray(lineWords)) return chords;
  for (const palabra of lineWords) {
    if (!Array.isArray(palabra)) continue;
    for (const silaba of palabra) {
      if (silaba.acorde && silaba.acorde.trim()) {
        chords.push(silaba.acorde.trim());
      }
    }
  }
  return chords;
};

const StudioStepAcordes = ({
  letraRaw,
  setLetraRaw,
  tono = 'C',
  setTono,
  sections = [],
  selectedSectionIndex = 0,
  onSelectSection,
  onPrev,
  onNext,
  canEditChords = true,
  canEditStructure = true,
}) => {
  const [selectedChord, setSelectedChord] = useState(tono || 'C');
  const [customChordInput, setCustomChordInput] = useState('');
  const [undoStack, setUndoStack] = useState([]);

  // Modal state when clicking on '+' or an existing chord
  // chordModalSlot: {
  //   isInstrumental: boolean,
  //   isFirstChord?: boolean,
  //   isNewLine?: boolean,
  //   secIdx: number,
  //   lineIdx: number,
  //   chordIdx?: number,
  //   wordIdx?: number,
  //   sylIdx?: number,
  //   currentChord: string,
  //   targetWordText?: string,
  //   targetSyllableText?: string,
  //   positionLabel?: string,
  //   mode: 'insert' | 'edit'
  // }
  const [chordModalSlot, setChordModalSlot] = useState(null);
  const [manualChordInput, setManualChordInput] = useState('');

  // Diatonic chords for the current key
  const paletteChords = useMemo(() => {
    return getDiatonicChords(tono || 'C');
  }, [tono]);

  const mainDiatonic = useMemo(() => paletteChords.filter(c => c.isDiatonic), [paletteChords]);
  const secondaryChords = useMemo(() => paletteChords.filter(c => !c.isDiatonic), [paletteChords]);

  const currentSection = sections[selectedSectionIndex] || sections[0] || null;

  // Escape key to close modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && chordModalSlot) {
        setChordModalSlot(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [chordModalSlot]);

  // Central state update with Undo history
  const updateWithUndo = (newLetraRaw) => {
    if (newLetraRaw === letraRaw) return;
    setUndoStack(prev => [...prev.slice(-25), letraRaw]);
    setLetraRaw(newLetraRaw);
  };

  const handleUndo = () => {
    if (!undoStack.length || !canEditChords) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack(prev => prev.slice(0, -1));
    setLetraRaw(previous);
  };

  // Handle global transposition
  const handleTranspose = (semitones) => {
    if (!canEditChords || !semitones) return;
    const newLetraRaw = transposeLetraRaw(letraRaw, semitones);
    updateWithUndo(newLetraRaw);
    if (setTono && tono) {
      const nextKey = transponerNota(tono, semitones);
      setTono(nextKey);
      setSelectedChord(nextKey);
    }
  };

  // Open modal for vocal lyric syllables
  const openChordModal = (secIdx, lineIdx, wordIdx, sylIdx, silaba, palabra, isExisting) => {
    if (!canEditChords) return;
    const fullWord = (palabra || []).map(s => s.texto).join('').trim();
    const sylText = silaba.texto === '\u00A0' ? 'espacio' : silaba.texto;
    setChordModalSlot({
      isInstrumental: false,
      secIdx,
      lineIdx,
      wordIdx,
      sylIdx,
      currentChord: silaba.acorde || '',
      targetWordText: fullWord || sylText || 'palabra',
      targetSyllableText: sylText,
      mode: isExisting ? 'edit' : 'insert'
    });
    setManualChordInput(isExisting ? (silaba.acorde || '') : '');
  };

  // Move chord in instrumental line
  const handleMoveChord = (secIdx, lineIdx, chordIdx, direction) => {
    if (!canEditChords) return;
    const updated = moveInstrumentalChord(letraRaw, secIdx, lineIdx, chordIdx, direction);
    updateWithUndo(updated);
  };

  // Direct delete chord from chip
  const handleDeleteChord = (secIdx, lineIdx, chordIdx) => {
    if (!canEditChords) return;
    const updated = deleteInstrumentalChord(letraRaw, secIdx, lineIdx, chordIdx);
    updateWithUndo(updated);
  };

  // Apply chord from modal (handles both instrumental and vocal lyrics)
  const handleApplyChord = (chordToApply) => {
    if (!canEditChords || !chordModalSlot) return;
    const cleanChord = (chordToApply || '').trim();
    if (!cleanChord) return;

    let updated = letraRaw;
    if (chordModalSlot.isInstrumental) {
      if (chordModalSlot.isFirstChord) {
        updated = addFirstInstrumentalChordToSection(
          letraRaw,
          chordModalSlot.secIdx,
          cleanChord
        );
      } else if (chordModalSlot.isNewLine) {
        updated = addInstrumentalLineToSection(
          letraRaw,
          chordModalSlot.secIdx,
          cleanChord
        );
      } else if (chordModalSlot.mode === 'insert') {
        updated = insertInstrumentalChord(
          letraRaw,
          chordModalSlot.secIdx,
          chordModalSlot.lineIdx,
          chordModalSlot.chordIdx,
          cleanChord
        );
      } else if (chordModalSlot.mode === 'edit') {
        updated = updateInstrumentalChord(
          letraRaw,
          chordModalSlot.secIdx,
          chordModalSlot.lineIdx,
          chordModalSlot.chordIdx,
          cleanChord
        );
      }
    } else {
      updated = setChordAtPosition(
        letraRaw,
        chordModalSlot.secIdx,
        chordModalSlot.lineIdx,
        chordModalSlot.wordIdx,
        chordModalSlot.sylIdx,
        cleanChord
      );
    }

    updateWithUndo(updated);
    setChordModalSlot(null);
    setManualChordInput('');
  };

  // Remove chord from modal
  const handleRemoveChordFromModal = () => {
    if (!canEditChords || !chordModalSlot) return;

    let updated = letraRaw;
    if (chordModalSlot.isInstrumental) {
      updated = deleteInstrumentalChord(
        letraRaw,
        chordModalSlot.secIdx,
        chordModalSlot.lineIdx,
        chordModalSlot.chordIdx
      );
    } else {
      updated = setChordAtPosition(
        letraRaw,
        chordModalSlot.secIdx,
        chordModalSlot.lineIdx,
        chordModalSlot.wordIdx,
        chordModalSlot.sylIdx,
        ''
      );
    }

    updateWithUndo(updated);
    setChordModalSlot(null);
    setManualChordInput('');
  };

  // Check section lines & empty state
  const rawItems = currentSection?.section?.items || [];
  const lyricItems = rawItems.filter(item => item.type === 'lyrics');
  const hasLyricsOrChords = lyricItems.length > 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Banner de Paso */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-zinc-900/60 border border-white/10">
        <div>
          <span className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-400">Paso 4 de 5</span>
          <h2 className="text-xl font-black text-white mt-0.5">Colocación Visual de Acordes</h2>
          <p className="text-zinc-400 text-xs mt-1">
            {canEditChords
              ? 'Inserta y reordena acordes sobre la letra o en progresiones instrumentales de forma visual e intuitiva.'
              : 'Visualiza la distribución exacta de acordes y progresiones instrumentales.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {undoStack.length > 0 && canEditChords && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1.5 px-3 py-3 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-black text-xs uppercase tracking-wider transition-all active:scale-95 shadow-sm"
              title="Deshacer último cambio de acordes"
            >
              <RotateCcw size={14} />
              <span className="hidden sm:inline">Deshacer</span>
              <span className="text-[10px] opacity-75">({undoStack.length})</span>
            </button>
          )}
          {onPrev && (
            <button
              type="button"
              onClick={onPrev}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs uppercase tracking-wider transition-colors"
            >
              <ArrowLeft size={16} />
              <span>Letra</span>
            </button>
          )}
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
            >
              <span>Vista Previa</span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Aviso de restricción si no tiene permisos de acordes */}
      {!canEditChords && (
        <PermissionLockNotice
          title="Acordes en Solo Lectura"
          message="No dispones de permiso para modificar ni transportar los acordes. Puedes visualizar su distribución exacta sobre la letra y progresiones instrumentales."
          badge="🔒 Solo lectura"
        />
      )}

      {/* Barra de Transposición y Tonalidad */}
      <div className="p-4 rounded-3xl bg-zinc-900/60 border border-white/5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-black uppercase tracking-wider text-zinc-400">Tonalidad:</span>
          <span className="px-3 py-1 rounded-xl bg-amber-500 text-zinc-950 font-black text-sm shadow-sm">
            {tono || 'C'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-500 hidden sm:inline">Transponer canción:</span>
          <button
            type="button"
            onClick={() => handleTranspose(-1)}
            disabled={!canEditChords}
            className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ♭ -1 Semitono
          </button>
          <button
            type="button"
            onClick={() => handleTranspose(1)}
            disabled={!canEditChords}
            className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ♯ +1 Semitono
          </button>
        </div>
      </div>

      {/* Paleta de Acordes Diatónicos e Inversiones */}
      <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center gap-2">
            <Music size={14} className="text-amber-400" />
            <span>Paleta de Acordes en Tonalidad ({tono || 'C'})</span>
          </span>
          <span className="text-[11px] text-zinc-500 hidden sm:inline">
            {canEditChords
              ? 'Toca "+" para insertar acordes en la letra o en bloques instrumentales'
              : 'Acordes armónicos de la tonalidad'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {paletteChords.map((item) => {
            const isSelected = selectedChord === item.chord;
            return (
              <button
                key={item.chord}
                type="button"
                disabled={!canEditChords}
                onClick={() => {
                  if (!canEditChords) return;
                  setSelectedChord(item.chord);
                  setCustomChordInput('');
                }}
                className={`px-3 py-2 rounded-xl text-xs font-black transition-all flex flex-col items-center ${
                  !canEditChords
                    ? 'bg-zinc-950/80 text-zinc-400 border border-white/5 cursor-default opacity-80'
                    : isSelected
                    ? 'bg-amber-500 text-zinc-950 shadow-md shadow-amber-500/25 scale-105'
                    : 'bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border border-white/5'
                }`}
              >
                <span>{item.chord}</span>
                <span className={`text-[9px] ${isSelected && canEditChords ? 'text-zinc-900/80 font-bold' : 'text-zinc-500'}`}>
                  {item.degree}
                </span>
              </button>
            );
          })}

          {/* Acorde personalizado rápido */}
          {canEditChords && (
            <div className="flex items-center gap-1.5 ml-auto">
              <input
                type="text"
                value={customChordInput}
                onChange={(e) => {
                  setCustomChordInput(e.target.value);
                  setSelectedChord(e.target.value);
                }}
                placeholder="Otro acorde..."
                className="w-28 px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-white placeholder-zinc-600 text-xs font-bold focus:outline-none focus:border-amber-500"
              />
            </div>
          )}
        </div>
      </div>

      {/* Selector de Sección */}
      {sections.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
          {sections.map((sec, idx) => {
            const isSelected = selectedSectionIndex === idx;
            const style = sec.meta?.style || {};
            return (
              <button
                key={`${sec.title}-${idx}`}
                type="button"
                onClick={() => onSelectSection && onSelectSection(idx)}
                className={`whitespace-nowrap px-4 py-2 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
                  isSelected
                    ? `${style.badge || 'bg-amber-500 text-zinc-950'} shadow-lg scale-105`
                    : 'bg-zinc-900 text-zinc-400 hover:text-white border border-white/5'
                }`}
              >
                <span>{sec.title}</span>
                <span className="text-[10px] opacity-75">({sec.chordCount} acordes)</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Lienzo Musical: Letra con Acordes arriba y Progresiones Instrumentales */}
      <div className="p-6 rounded-3xl bg-zinc-900/50 border border-white/5 space-y-6 min-h-[350px]">
        {currentSection ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${currentSection.meta?.style?.badge || 'bg-zinc-700 text-white'}`}>
                {currentSection.title}
              </span>
              <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                <Sparkles size={13} className="text-amber-400" />
                <span>
                  {canEditChords
                    ? 'Toca + para insertar acordes en la posición exacta'
                    : 'Acordes colocados en posición exacta'}
                </span>
              </span>
            </div>

            {/* Si la sección está totalmente vacía de letra y acordes */}
            {!hasLyricsOrChords ? (
              <div className="p-8 rounded-3xl bg-zinc-950/60 border border-dashed border-white/15 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
                  <Music size={26} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-black text-white">Esta sección no contiene acordes instrumentales aún</h4>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Crea una progresión armónica visual para esta sección (como una introducción, interludio, puente o solo instrumental).
                  </p>
                </div>
                {canEditChords && (
                  <button
                    type="button"
                    onClick={() => {
                      setChordModalSlot({
                        isInstrumental: true,
                        isFirstChord: true,
                        secIdx: selectedSectionIndex,
                        lineIdx: 0,
                        chordIdx: 0,
                        currentChord: '',
                        mode: 'insert',
                        positionLabel: 'como primer acorde instrumental'
                      });
                      setManualChordInput('');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
                  >
                    <Plus size={16} />
                    <span>Agregar primer acorde</span>
                  </button>
                )}
              </div>
            ) : (
              /* Líneas de la sección (instrumentales o letra) */
              <div className="space-y-5">
                {rawItems.map((item, itemIdx) => {
                  if (item.type === 'blank') {
                    return <div key={itemIdx} className="h-4" />;
                  }
                  if (item.type === 'cue') {
                    return (
                      <div key={itemIdx} className="text-xs font-bold text-violet-400 italic">
                        * {item.text}
                      </div>
                    );
                  }
                  if (item.type === 'lyrics' && item.line) {
                    // Count lyric line index
                    let lyricLineIndex = 0;
                    for (let i = 0; i < itemIdx; i++) {
                      if (rawItems[i]?.type === 'lyrics') lyricLineIndex++;
                    }

                    const isInstrumental = isLineInstrumental(item.line);

                    // ==========================================
                    // CASO 1: LÍNEA INSTRUMENTAL (Progression)
                    // ==========================================
                    if (isInstrumental) {
                      const chords = getChordsFromInstrumentalLine(item.line);

                      return (
                        <div
                          key={itemIdx}
                          className="p-4 rounded-2xl bg-zinc-950/70 border border-amber-500/20 shadow-inner space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black uppercase tracking-wider text-amber-400/90 flex items-center gap-1.5">
                              <Music size={13} className="text-amber-400" />
                              <span>Progresión Instrumental</span>
                              <span className="text-zinc-600 font-bold">•</span>
                              <span className="text-zinc-400 font-medium normal-case">
                                {chords.length} {chords.length === 1 ? 'acorde' : 'acordes'}
                              </span>
                            </span>
                            {canEditChords && (
                              <span className="text-[10px] text-zinc-500 hidden sm:inline">
                                Usa [+] para insertar o toca un acorde para editar/mover
                              </span>
                            )}
                          </div>

                          {/* Chips & Plus Buttons Flow */}
                          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 py-1">
                            {/* Botón '+' al inicio de la progresión */}
                            {canEditChords && (
                              <button
                                type="button"
                                onClick={() => {
                                  setChordModalSlot({
                                    isInstrumental: true,
                                    secIdx: selectedSectionIndex,
                                    lineIdx: lyricLineIndex,
                                    chordIdx: 0,
                                    currentChord: '',
                                    mode: 'insert',
                                    positionLabel: 'al inicio de la progresión'
                                  });
                                  setManualChordInput('');
                                }}
                                className="w-7 h-7 rounded-xl bg-zinc-900/90 hover:bg-amber-500 hover:text-zinc-950 text-zinc-400 border border-white/10 hover:border-amber-400/50 flex items-center justify-center transition-all shadow-sm active:scale-95"
                                title="Insertar acorde al inicio"
                              >
                                <Plus size={14} />
                              </button>
                            )}

                            {chords.map((chord, cIdx) => (
                              <div key={cIdx} className="flex items-center gap-2 sm:gap-2.5">
                                {/* Chord Chip Card */}
                                <div
                                  className={`group relative flex items-center gap-1 px-3 py-1.5 rounded-xl border transition-all ${
                                    canEditChords
                                      ? 'bg-gradient-to-b from-amber-500/20 to-amber-500/10 border-amber-500/40 text-amber-300 hover:border-amber-400 hover:shadow-md hover:shadow-amber-500/10 cursor-pointer'
                                      : 'bg-zinc-900 border-white/5 text-amber-400/90 cursor-default'
                                  }`}
                                >
                                  {/* Mover a la izquierda */}
                                  {canEditChords && cIdx > 0 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleMoveChord(selectedSectionIndex, lyricLineIndex, cIdx, 'left');
                                      }}
                                      className="p-1 rounded-lg text-amber-400/60 hover:text-amber-300 hover:bg-amber-500/20 transition-colors"
                                      title="Mover acorde a la izquierda"
                                    >
                                      <ChevronLeft size={13} />
                                    </button>
                                  )}

                                  {/* Nombre del Acorde (Clic abre modal) */}
                                  <button
                                    type="button"
                                    disabled={!canEditChords}
                                    onClick={() => {
                                      if (!canEditChords) return;
                                      setChordModalSlot({
                                        isInstrumental: true,
                                        secIdx: selectedSectionIndex,
                                        lineIdx: lyricLineIndex,
                                        chordIdx: cIdx,
                                        currentChord: chord,
                                        mode: 'edit',
                                        positionLabel: `posición ${cIdx + 1}`
                                      });
                                      setManualChordInput(chord);
                                    }}
                                    className="text-sm sm:text-base font-black tracking-tight text-amber-300 hover:text-amber-200 transition-colors px-1"
                                    title={canEditChords ? "Toca para editar acorde" : "Acorde instrumental"}
                                  >
                                    {chord}
                                  </button>

                                  {/* Mover a la derecha */}
                                  {canEditChords && cIdx < chords.length - 1 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleMoveChord(selectedSectionIndex, lyricLineIndex, cIdx, 'right');
                                      }}
                                      className="p-1 rounded-lg text-amber-400/60 hover:text-amber-300 hover:bg-amber-500/20 transition-colors"
                                      title="Mover acorde a la derecha"
                                    >
                                      <ChevronRight size={13} />
                                    </button>
                                  )}

                                  {/* Botón eliminar directo */}
                                  {canEditChords && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteChord(selectedSectionIndex, lyricLineIndex, cIdx);
                                      }}
                                      className="p-1 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/15 transition-colors ml-0.5"
                                      title="Eliminar este acorde"
                                    >
                                      <X size={12} />
                                    </button>
                                  )}
                                </div>

                                {/* Botón '+' después de este acorde */}
                                {canEditChords && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setChordModalSlot({
                                        isInstrumental: true,
                                        secIdx: selectedSectionIndex,
                                        lineIdx: lyricLineIndex,
                                        chordIdx: cIdx + 1,
                                        currentChord: '',
                                        mode: 'insert',
                                        positionLabel: cIdx === chords.length - 1 ? 'al final de la progresión' : `entre ${chord} y ${chords[cIdx + 1]}`
                                      });
                                      setManualChordInput('');
                                    }}
                                    className="w-7 h-7 rounded-xl bg-zinc-900/90 hover:bg-amber-500 hover:text-zinc-950 text-zinc-400 border border-white/10 hover:border-amber-400/50 flex items-center justify-center transition-all shadow-sm active:scale-95"
                                    title={cIdx === chords.length - 1 ? "Insertar acorde al final" : `Insertar acorde después de ${chord}`}
                                  >
                                    <Plus size={14} />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    // ==========================================
                    // CASO 2: LÍNEA VOCAL CON LETRA
                    // ==========================================
                    return (
                      <div
                        key={itemIdx}
                        className="flex flex-wrap items-end gap-x-4 gap-y-3 p-3.5 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-colors"
                      >
                        {item.line.map((palabra, wordIdx) => (
                          <div key={wordIdx} className="flex items-end">
                            {palabra.map((silaba, sylIdx) => {
                              const hasChord = Boolean(silaba.acorde && silaba.acorde.trim());
                              return (
                                <div
                                  key={sylIdx}
                                  className={`inline-flex flex-col items-center group relative ${canEditChords ? 'cursor-pointer' : 'cursor-default'}`}
                                  onClick={canEditChords ? () => {
                                    openChordModal(
                                      selectedSectionIndex,
                                      lyricLineIndex,
                                      wordIdx,
                                      sylIdx,
                                      silaba,
                                      palabra,
                                      hasChord
                                    );
                                  } : undefined}
                                >
                                  {/* Ranura de Acorde Arriba */}
                                  <div className="min-h-[28px] flex items-center justify-center mb-1">
                                    {hasChord ? (
                                      <span
                                        className={`px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-black tracking-tight shadow-sm transition-all ${
                                          canEditChords
                                            ? 'hover:bg-amber-500 hover:text-zinc-950 cursor-pointer'
                                            : 'cursor-default opacity-90'
                                        }`}
                                        title={canEditChords ? "Toca para editar o cambiar acorde" : "Acorde asignado (solo lectura)"}
                                      >
                                        {silaba.acorde}
                                      </span>
                                    ) : (
                                      canEditChords && (
                                        <span
                                          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 px-2 py-0.5 rounded-lg text-xs font-black bg-zinc-800/90 text-zinc-400 hover:bg-amber-500 hover:text-zinc-950 border border-white/5 transition-all shadow-sm active:scale-95"
                                          title="Añadir acorde aquí"
                                        >
                                          +
                                        </span>
                                      )
                                    )}
                                  </div>

                                  {/* Texto de la Sílaba/Palabra */}
                                  <span className={`text-sm font-extrabold text-zinc-100 tracking-wide select-none transition-colors ${canEditChords ? 'group-hover:text-amber-200' : ''}`}>
                                    {silaba.texto === '\u00A0' ? '␣' : silaba.texto}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  }
                  return null;
                })}

                {/* Botón "+ Nueva línea de acordes" (protegido por canEditStructure y canEditChords) */}
                {canEditStructure && canEditChords && (
                  <div className="pt-2 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setChordModalSlot({
                          isInstrumental: true,
                          isNewLine: true,
                          secIdx: selectedSectionIndex,
                          lineIdx: lyricItems.length,
                          chordIdx: 0,
                          currentChord: '',
                          mode: 'insert',
                          positionLabel: 'en nueva línea instrumental'
                        });
                        setManualChordInput('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-amber-300 border border-white/10 text-xs font-bold transition-all shadow-sm active:scale-95"
                      title="Añadir una nueva línea de progresión armónica a esta sección"
                    >
                      <Plus size={14} className="text-amber-400" />
                      <span>+ Nueva línea de acordes</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-12 text-zinc-500 font-bold text-sm">
            No hay secciones disponibles. Ve al Paso 2 para crear una sección.
          </div>
        )}
      </div>

      {/* Modal / Bottom Sheet para Insertar o Editar Acorde al pulsar "+" o chip */}
      {canEditChords && chordModalSlot && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
          onClick={() => setChordModalSlot(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-950 border-t sm:border border-white/10 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Indicador táctil en móvil */}
            <div className="w-12 h-1.5 bg-zinc-800 rounded-full mx-auto sm:hidden mb-2" />

            {/* Cabecera del Modal */}
            <div className="flex items-start justify-between gap-3 border-b border-white/5 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Music size={12} />
                  <span>
                    {chordModalSlot.isInstrumental
                      ? chordModalSlot.isFirstChord
                        ? 'Primer Acorde'
                        : chordModalSlot.isNewLine
                        ? 'Nueva Línea Instrumental'
                        : chordModalSlot.mode === 'edit'
                        ? 'Editar Acorde Instrumental'
                        : 'Insertar Acorde Instrumental'
                      : chordModalSlot.mode === 'edit'
                      ? 'Editar Acorde'
                      : 'Nuevo Acorde'}
                  </span>
                </span>
                <h4 className="text-base font-black text-white mt-0.5">
                  {chordModalSlot.mode === 'edit' ? 'Cambiar o Eliminar Acorde' : 'Seleccionar Acorde'}
                </h4>
                <div className="flex items-center gap-2 mt-1 text-xs text-zinc-400">
                  {chordModalSlot.isInstrumental ? (
                    <span>{chordModalSlot.positionLabel || 'Progresión instrumental'}</span>
                  ) : (
                    <span>Sobre: <strong className="text-zinc-200">&quot;{chordModalSlot.targetWordText}&quot;</strong></span>
                  )}
                  <span className="text-zinc-600">•</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-300 font-bold text-[11px]">
                    Tono: {tono || 'C'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChordModalSlot(null)}
                className="p-1.5 rounded-xl text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
                title="Cerrar (Esc)"
              >
                <X size={18} />
              </button>
            </div>

            {/* Si está en modo editar, mostrar el acorde actual */}
            {chordModalSlot.mode === 'edit' && chordModalSlot.currentChord && (
              <div className="p-3 rounded-2xl bg-zinc-900 border border-white/5 flex items-center justify-between">
                <span className="text-xs text-zinc-400">Acorde actual en esta posición:</span>
                <span className="px-3 py-1 rounded-xl bg-amber-500 text-zinc-950 font-black text-xs shadow-sm">
                  {chordModalSlot.currentChord}
                </span>
              </div>
            )}

            {/* Bloque 1: Acordes sugeridos en la tonalidad */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Acordes sugeridos ({tono || 'C'})
                </span>
                <span className="text-[10px] text-zinc-500">Toca para insertar directo</span>
              </div>

              {/* Acordes diatónicos principales */}
              <div className="grid grid-cols-4 sm:grid-cols-4 gap-2">
                {mainDiatonic.map((item) => {
                  const isCurrent = chordModalSlot.currentChord === item.chord;
                  return (
                    <button
                      key={item.chord}
                      type="button"
                      onClick={() => handleApplyChord(item.chord)}
                      className={`p-2.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center active:scale-95 ${
                        isCurrent
                          ? 'bg-amber-500 text-zinc-950 border-amber-400 shadow-md shadow-amber-500/20'
                          : 'bg-zinc-900/90 hover:bg-amber-500 hover:text-zinc-950 text-zinc-200 border-white/5 hover:border-amber-400/50'
                      }`}
                    >
                      <span className="text-sm font-black tracking-tight">{item.chord}</span>
                      <span className={`text-[10px] font-bold mt-0.5 ${isCurrent ? 'text-zinc-900/80' : 'text-zinc-400'}`}>
                        {item.degree}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Inversiones y acordes comunes si existen */}
              {secondaryChords.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <span className="text-[11px] font-bold text-zinc-400">Inversiones y suspensiones comunes:</span>
                  <div className="grid grid-cols-4 gap-2">
                    {secondaryChords.map((item) => {
                      const isCurrent = chordModalSlot.currentChord === item.chord;
                      return (
                        <button
                          key={item.chord}
                          type="button"
                          onClick={() => handleApplyChord(item.chord)}
                          className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center justify-center active:scale-95 ${
                            isCurrent
                              ? 'bg-amber-500 text-zinc-950 border-amber-400 shadow-sm'
                              : 'bg-zinc-900 hover:bg-amber-500 hover:text-zinc-950 text-zinc-300 border-white/5 hover:border-amber-400/50'
                          }`}
                        >
                          <span className="text-xs font-black">{item.chord}</span>
                          <span className={`text-[9px] font-medium ${isCurrent ? 'text-zinc-900/80' : 'text-zinc-400'}`}>
                            {item.degree}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bloque 2: Otro Acorde (Personalizado) */}
            <div className="pt-2 border-t border-white/5 space-y-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
                Otro acorde (personalizado)
              </span>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={manualChordInput}
                  onChange={(e) => setManualChordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyChord(manualChordInput);
                    }
                  }}
                  placeholder="Ej. F#m7, A/C#, Bb, Cadd9..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-white placeholder-zinc-500 text-xs font-bold focus:outline-none focus:border-amber-500 transition-colors"
                />
                <button
                  type="button"
                  disabled={!manualChordInput.trim()}
                  onClick={() => handleApplyChord(manualChordInput)}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-black text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-md active:scale-95"
                >
                  <Check size={14} />
                  <span>Aplicar</span>
                </button>
              </div>

              {/* Botones de ayuda táctil rápida para acordes y tensiones */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-zinc-400 font-bold mr-1">Tónica:</span>
                  {ROOT_NOTES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setManualChordInput((prev) => prev + n)}
                      className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[11px] font-black border border-white/5 active:scale-95 transition-all"
                    >
                      {n}
                    </button>
                  ))}
                  {manualChordInput && (
                    <button
                      type="button"
                      onClick={() => setManualChordInput('')}
                      className="ml-auto px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 text-[10px] font-bold"
                    >
                      Borrar
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-zinc-400 font-bold mr-1">Variación:</span>
                  {QUICK_MODIFIERS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setManualChordInput((prev) => prev + m)}
                      className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-amber-300 text-[11px] font-black border border-white/5 active:scale-95 transition-all"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Bloque 3: Eliminar Acorde (solo si ya tenía acorde) */}
            {chordModalSlot.mode === 'edit' && (
              <div className="pt-2 border-t border-white/5">
                <button
                  type="button"
                  onClick={handleRemoveChordFromModal}
                  className="w-full py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-98"
                >
                  <Trash2 size={14} />
                  <span>Eliminar Acorde ({chordModalSlot.currentChord})</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default StudioStepAcordes;
