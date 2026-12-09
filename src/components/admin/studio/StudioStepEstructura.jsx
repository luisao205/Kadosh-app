import { useState } from 'react';
import {
  Layers,
  Plus,
  ArrowLeft,
  ArrowRight,
  Edit,
  Music2,
  Repeat,
  MessageSquare,
  Copy,
  Trash2,
  ChevronUp,
  ChevronDown,
  Undo2,
  Monitor,
  Music,
  Sparkles,
  AlertTriangle,
  X
} from 'lucide-react';
import {
  appendSectionToLetraRaw,
  duplicateSectionInLetraRaw,
  deleteSectionFromLetraRaw,
  reorderSectionInLetraRaw,
  restoreDeletedSectionInLetraRaw,
  insertCueInSection,
  removeCueFromSection
} from '../../../utils/studioParser';
import PermissionLockNotice from './PermissionLockNotice';

const PRESET_SECCIONES = [
  'Intro',
  'Verso 1',
  'Verso 2',
  'Pre-Coro',
  'Coro',
  'Puente',
  'Instrumental',
  'Espontáneo',
  'Final'
];

const PRESET_CUES = [
  'Subida',
  'Baja dinámica',
  'Entra batería',
  'Solo voces',
  'Todos juntos',
  'Corte',
  'Repetir coro',
  'Final suave'
];

const StudioStepEstructura = ({
  letraRaw,
  setLetraRaw,
  sections = [],
  onNavigateToStep,
  onPrev,
  onNext,
  onSelectSection,
  canEditStructure = true,
  canEditLyrics = true,
  canEditChords = true,
}) => {
  const [deletedHistory, setDeletedHistory] = useState(null); // { block, index, title }
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState(null);
  const [showCustomSectionModal, setShowCustomSectionModal] = useState(false);
  const [customSectionInput, setCustomSectionInput] = useState('');
  const [showCustomCueModal, setShowCustomCueModal] = useState(false);
  const [customCueInput, setCustomCueInput] = useState('');
  const [targetCueSectionIdx, setTargetCueSectionIdx] = useState(0);

  const handleAddSection = (sectionName) => {
    if (!canEditStructure) return;
    const updated = appendSectionToLetraRaw(letraRaw, sectionName);
    setLetraRaw(updated);
  };

  const handleAddCustomSection = (e) => {
    if (e) e.preventDefault();
    if (!canEditStructure) return;
    const clean = customSectionInput.trim();
    if (!clean) return;
    handleAddSection(clean);
    setCustomSectionInput('');
    setShowCustomSectionModal(false);
  };

  const handleAddCueToSection = (cueText, secIdx = 0) => {
    if (!canEditStructure) return;
    if (!cueText || !cueText.trim()) return;
    const updated = insertCueInSection(letraRaw, secIdx, cueText);
    setLetraRaw(updated);
  };

  const handleRemoveCue = (secIdx, cueText) => {
    if (!canEditStructure) return;
    const updated = removeCueFromSection(letraRaw, secIdx, cueText);
    setLetraRaw(updated);
  };

  const handleSubmitCustomCue = (e) => {
    if (e) e.preventDefault();
    if (!canEditStructure) return;
    const clean = customCueInput.trim();
    if (!clean) return;
    handleAddCueToSection(clean, targetCueSectionIdx);
    setCustomCueInput('');
    setShowCustomCueModal(false);
  };

  const handleEditLyrics = (sectionIndex) => {
    if (onSelectSection) onSelectSection(sectionIndex);
    if (onNavigateToStep) onNavigateToStep(3);
  };

  const handleEditChords = (sectionIndex) => {
    if (onSelectSection) onSelectSection(sectionIndex);
    if (onNavigateToStep) onNavigateToStep(4);
  };

  const handleDuplicate = (sectionIndex) => {
    if (!canEditStructure) return;
    const updated = duplicateSectionInLetraRaw(letraRaw, sectionIndex);
    setLetraRaw(updated);
  };

  const handleDelete = (sectionIndex) => {
    if (!canEditStructure) return;
    const res = deleteSectionFromLetraRaw(letraRaw, sectionIndex);
    setDeletedHistory({
      block: res.deletedBlock,
      index: res.deletedIndex,
      title: res.deletedTitle
    });
    setLetraRaw(res.updatedLetraRaw);
    setConfirmDeleteIdx(null);
  };

  const handleUndo = () => {
    if (!canEditStructure || !deletedHistory) return;
    const restored = restoreDeletedSectionInLetraRaw(
      letraRaw,
      deletedHistory.block,
      deletedHistory.index
    );
    setLetraRaw(restored);
    setDeletedHistory(null);
  };

  const handleMoveUp = (sectionIndex) => {
    if (!canEditStructure || sectionIndex <= 0) return;
    const updated = reorderSectionInLetraRaw(letraRaw, sectionIndex, sectionIndex - 1);
    setLetraRaw(updated);
  };

  const handleMoveDown = (sectionIndex) => {
    if (!canEditStructure || sectionIndex >= sections.length - 1) return;
    const updated = reorderSectionInLetraRaw(letraRaw, sectionIndex, sectionIndex + 1);
    setLetraRaw(updated);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Banner de Paso */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-3xl bg-zinc-900/60 border border-white/10">
        <div>
          <span className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-400">Paso 2 de 5</span>
          <h2 className="text-xl font-black text-white mt-0.5">Estructura y Mapa de Secciones</h2>
          <p className="text-zinc-400 text-xs mt-1">Organiza la secuencia de la canción, añade, duplica, reordena o elimina secciones.</p>
        </div>
        <div className="flex items-center gap-2">
          {onPrev && (
            <button
              type="button"
              onClick={onPrev}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs uppercase tracking-wider transition-colors"
            >
              <ArrowLeft size={16} />
              <span>Datos</span>
            </button>
          )}
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
            >
              <span>Letra</span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Aviso de restricción si no tiene permisos de estructura */}
      {!canEditStructure && (
        <PermissionLockNotice
          title="Estructura en Solo Lectura"
          message="No dispones de permiso para modificar la estructura de la canción (agregar, duplicar, reordenar o eliminar secciones, ni cues). Puedes navegar entre ellas y consultar su contenido."
          badge="🔒 Solo lectura"
        />
      )}

      {/* Banner de Deshacer Eliminación */}
      {deletedHistory && canEditStructure && (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 text-xs">
            <AlertTriangle size={15} className="text-amber-400" />
            <span>
              Sección eliminada: <strong>{deletedHistory.title}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-black uppercase tracking-wider hover:bg-amber-400 shadow-sm active:scale-95 transition-all"
          >
            <Undo2 size={13} />
            <span>Deshacer</span>
          </button>
        </div>
      )}

      {/* Agregar Nuevas Secciones Rápidas */}
      {canEditStructure && (
        <div className="p-4 sm:p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300">
            <Plus size={14} className="text-amber-400" />
            <span>Agregar Nueva Sección</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESET_SECCIONES.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => handleAddSection(name)}
                className="px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border border-white/5 hover:border-amber-500/30 text-xs font-bold transition-all active:scale-95"
              >
                + {name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCustomSectionModal(true)}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-black transition-all active:scale-95 flex items-center gap-1.5"
            >
              <Plus size={13} className="text-amber-400" />
              <span>Sección personalizada</span>
            </button>
          </div>
        </div>
      )}

      {/* Agregar Indicaciones (Cues) */}
      {canEditStructure && (
        <div className="p-4 sm:p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-violet-300">
            <MessageSquare size={14} className="text-violet-400" />
            <span>Indicaciones Dinámicas (Cues de Ensayo)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESET_CUES.map((cue) => (
              <button
                key={cue}
                type="button"
                onClick={() => handleAddCueToSection(cue, 0)}
                className="px-3 py-1.5 rounded-xl bg-violet-500/10 hover:bg-violet-500/20 text-violet-300 border border-violet-500/20 text-xs font-semibold transition-all active:scale-95"
              >
                * {cue}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setTargetCueSectionIdx(0);
                setShowCustomCueModal(true);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/35 text-xs font-black transition-all active:scale-95 flex items-center gap-1.5"
            >
              <Sparkles size={13} className="text-violet-400" />
              <span>Indicación personalizada</span>
            </button>
          </div>
        </div>
      )}

      {/* Lista de Secciones Actuales */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-black uppercase tracking-wider text-zinc-400">
            Secciones en la Canción ({sections.length})
          </span>
          <span className="text-xs text-zinc-500 hidden sm:inline">Usa los controles para duplicar, reordenar o editar</span>
        </div>

        {sections.length === 0 ? (
          <div className="p-10 rounded-3xl bg-zinc-900/30 border border-dashed border-white/10 text-center space-y-3">
            <Layers size={36} className="mx-auto text-zinc-600" />
            <p className="text-zinc-400 font-bold text-sm">No hay secciones todavía.</p>
            <p className="text-zinc-500 text-xs max-w-sm mx-auto">
              Utiliza los botones de arriba para agregar tu primera sección (ej. Intro o Verso 1).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sections.map((sec, idx) => {
              const style = sec.meta?.style || {};
              return (
                <div
                  key={`${sec.title}-${idx}`}
                  className="p-4 sm:p-5 rounded-3xl bg-zinc-900/50 border border-white/5 hover:border-white/15 transition-all flex flex-col justify-between gap-4 group"
                >
                  <div className="space-y-2.5">
                    {/* Header de la tarjeta con nombre, posición y reordenamiento */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${style.badge || 'bg-zinc-700 text-white'}`}>
                          {sec.title}
                        </span>
                        <span className="text-[10px] font-bold text-zinc-500">#{idx + 1}</span>
                        {canEditStructure && (
                          <button
                            type="button"
                            onClick={() => {
                              setTargetCueSectionIdx(idx);
                              setShowCustomCueModal(true);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-violet-300 border border-white/5 text-[10px] font-bold transition-colors inline-flex items-center gap-1"
                            title="Agregar indicación musical a esta sección"
                          >
                            <Plus size={10} />
                            <span>Cue</span>
                          </button>
                        )}
                      </div>

                      {/* Botones de Reordenamiento */}
                      {canEditStructure && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveUp(idx)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-20 text-zinc-300 transition-colors"
                            title="Mover arriba"
                          >
                            <ChevronUp size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveDown(idx)}
                            disabled={idx === sections.length - 1}
                            className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-20 text-zinc-300 transition-colors"
                            title="Mover abajo"
                          >
                            <ChevronDown size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Metadatos Vectoriales Profesionales (Sin Emojis) */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-zinc-950 border border-white/5 text-[11px] font-semibold text-zinc-300">
                        <Monitor size={12} className="text-sky-400" />
                        <span>{sec.slideCount} {sec.slideCount === 1 ? 'slide' : 'slides'}</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-zinc-950 border border-white/5 text-[11px] font-semibold text-zinc-300">
                        <Music size={12} className="text-amber-400" />
                        <span>{sec.chordCount} {sec.chordCount === 1 ? 'acorde' : 'acordes'}</span>
                      </span>

                      {sec.repetition && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-bold">
                          <Repeat size={11} /> {sec.repeatCount}x
                        </span>
                      )}

                      {sec.cueText && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-violet-500/10 border border-violet-500/20 text-violet-300 text-[11px] font-bold">
                          <Sparkles size={11} />
                          <span>{sec.cueText}</span>
                          {canEditStructure && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveCue(idx, sec.cueText);
                              }}
                              className="p-0.5 hover:text-white hover:bg-violet-500/30 rounded text-violet-400 transition-colors"
                              title="Eliminar indicación"
                            >
                              <X size={10} />
                            </button>
                          )}
                        </span>
                      )}
                    </div>

                    {/* Resumen de texto */}
                    {sec.plainText && (
                      <p className="text-xs text-zinc-500 line-clamp-2 italic pt-1">
                        "{sec.plainText.slice(0, 95)}..."
                      </p>
                    )}
                  </div>

                  {/* Acciones de Edición, Duplicación y Eliminación */}
                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleEditLyrics(idx)}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/5 text-xs font-bold transition-colors"
                      >
                        <Edit size={13} />
                        <span>{canEditLyrics ? 'Editar Letra' : 'Ver Letra'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditChords(idx)}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 text-xs font-bold transition-colors"
                      >
                        <Music2 size={13} />
                        <span>{canEditChords ? 'Acordes' : 'Ver Acordes'}</span>
                      </button>
                    </div>

                    {canEditStructure && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleDuplicate(idx)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-white/5 text-[11px] font-bold transition-colors"
                          title="Duplicar esta sección exactamente con sus acordes y letra"
                        >
                          <Copy size={12} className="text-zinc-400" />
                          <span>Duplicar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteIdx(idx)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-[11px] font-bold transition-colors"
                          title="Eliminar esta aparición de la sección"
                        >
                          <Trash2 size={12} />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Confirmación de Eliminación */}
      {confirmDeleteIdx !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle size={24} />
              <h4 className="text-sm font-black uppercase tracking-wider text-white">¿Eliminar Sección?</h4>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Estás a punto de eliminar <strong>"{sections[confirmDeleteIdx]?.title}"</strong>.
              {sections[confirmDeleteIdx]?.chordCount > 0 && (
                <span className="block mt-1 text-amber-300">
                  ⚠️ Contiene {sections[confirmDeleteIdx].chordCount} acordes y {sections[confirmDeleteIdx].slideCount} diapositivas.
                </span>
              )}
            </p>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteIdx(null)}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs uppercase tracking-wider transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteIdx)}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-wider transition-colors shadow-lg shadow-red-600/20"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal de Sección Personalizada */}
      {showCustomSectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <form
            onSubmit={handleAddCustomSection}
            className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white">
                <Plus size={18} className="text-amber-400" />
                <h4 className="text-sm font-black uppercase tracking-wider">Nueva Sección</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomSectionModal(false)}
                className="text-zinc-500 hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              Escribe el nombre de la sección personalizada (ej. Solo de guitarra, Ministración, Interludio especial, Oración):
            </p>

            <input
              type="text"
              value={customSectionInput}
              onChange={(e) => setCustomSectionInput(e.target.value)}
              placeholder="Ej. Solo de guitarra"
              autoFocus
              className="w-full p-3.5 rounded-2xl bg-zinc-900 border border-white/10 text-white placeholder-zinc-600 text-sm font-bold focus:outline-none focus:border-amber-500/50"
            />

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomSectionModal(false)}
                className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-bold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!customSectionInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-black text-xs uppercase tracking-wider transition-colors shadow-lg shadow-amber-500/20"
              >
                Agregar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Indicación Dinámica Personalizada (Cue) */}
      {showCustomCueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <form
            onSubmit={handleSubmitCustomCue}
            className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white">
                <Sparkles size={18} className="text-violet-400" />
                <h4 className="text-sm font-black uppercase tracking-wider">Indicación Musical</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomCueModal(false)}
                className="text-zinc-500 hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              Instrucción para músicos y ensayo (no se muestra en la letra pública):
            </p>

            <input
              type="text"
              value={customCueInput}
              onChange={(e) => setCustomCueInput(e.target.value)}
              placeholder="Ej. Batería entra suave, Guitarra hace solo"
              autoFocus
              className="w-full p-3.5 rounded-2xl bg-zinc-900 border border-white/10 text-white placeholder-zinc-600 text-sm font-bold focus:outline-none focus:border-violet-500/50"
            />

            {sections.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Asignar a sección:
                </label>
                <select
                  value={targetCueSectionIdx}
                  onChange={(e) => setTargetCueSectionIdx(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-zinc-900 border border-white/10 text-zinc-200 text-xs font-semibold focus:outline-none focus:border-violet-500/50"
                >
                  {sections.map((sec, idx) => (
                    <option key={idx} value={idx}>
                      #{idx + 1} {sec.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomCueModal(false)}
                className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-bold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!customCueInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-black text-xs uppercase tracking-wider transition-colors shadow-lg shadow-violet-600/20"
              >
                Insertar Cue
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default StudioStepEstructura;
