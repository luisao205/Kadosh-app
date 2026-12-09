import { useState, useMemo } from 'react';
import { ArrowLeft, ArrowRight, Monitor, FileText, Split, AlertCircle, Sparkles, Undo2, X } from 'lucide-react';
import { getSectionPages } from '../../../utils/songParser';
import { splitRawSectionBlocks, insertSlideBreakInSection } from '../../../utils/studioParser';
import ProjectorSlideCanvas from './ProjectorSlideCanvas';
import PermissionLockNotice from './PermissionLockNotice';

const StudioStepLetra = ({
  letraRaw,
  setLetraRaw,
  sections = [],
  selectedSectionIndex = 0,
  onSelectSection,
  onPrev,
  onNext,
  fondoUrl,
  projectionStyle,
  canEditLyrics = true,
  canEditStructure = true,
}) => {
  const [activeTab, setActiveTab] = useState('section'); // 'section' | 'full'
  const [slideUndoHistory, setSlideUndoHistory] = useState(null); // { previousLetraRaw, sectionTitle }
  const [showSplitModal, setShowSplitModal] = useState(false);
  const currentSection = sections[selectedSectionIndex] || sections[0] || null;

  // Extract raw lines for current section from letraRaw
  const sectionRawText = useMemo(() => {
    if (!currentSection || !letraRaw) return '';
    const sectionBlocks = splitRawSectionBlocks(letraRaw);
    return sectionBlocks[selectedSectionIndex] || '';
  }, [letraRaw, selectedSectionIndex, currentSection]);

  const handleUpdateSectionText = (newText) => {
    if (!canEditLyrics) return;
    if (!letraRaw) {
      setLetraRaw(newText);
      return;
    }
    const sectionBlocks = splitRawSectionBlocks(letraRaw);
    if (!sectionBlocks[selectedSectionIndex]) {
      setLetraRaw(newText);
      return;
    }
    sectionBlocks[selectedSectionIndex] = newText.endsWith('\n\n') ? newText : (newText.endsWith('\n') ? `${newText}\n` : `${newText}\n\n`);
    setLetraRaw(sectionBlocks.join('').trimEnd() + '\n');
  };

  // Lyric lines available in the current section for splitting
  const currentLyricLines = useMemo(() => {
    if (!currentSection?.section?.items) return [];
    const lines = [];
    currentSection.section.items.forEach((item) => {
      if (item.type === 'lyrics' && item.line) {
        const text = item.line.map(w => w.map(s => s.texto === '\u00A0' ? '' : s.texto).join('')).join(' ').trim();
        if (text) lines.push(text);
      }
    });
    return lines;
  }, [currentSection]);

  const handleTriggerNewSlide = () => {
    if (!canEditStructure) return;
    if (activeTab === 'full') {
      const prev = letraRaw;
      const updated = letraRaw.trimEnd() + '\n\n';
      setSlideUndoHistory({ previousLetraRaw: prev, sectionTitle: 'Toda la Canción' });
      setLetraRaw(updated);
      return;
    }

    if (currentLyricLines.length <= 1) {
      // Single line or empty: append slide directly
      const { updatedLetraRaw, success, previousLetraRaw } = insertSlideBreakInSection(
        letraRaw,
        selectedSectionIndex,
        0
      );
      if (success) {
        setSlideUndoHistory({ previousLetraRaw, sectionTitle: currentSection?.title || 'Sección' });
        setLetraRaw(updatedLetraRaw);
      }
    } else {
      // Multiple lines: let user choose where to divide
      setShowSplitModal(true);
    }
  };

  const handleApplySplit = (lineIdx) => {
    if (!canEditStructure) return;
    const { updatedLetraRaw, success, previousLetraRaw } = insertSlideBreakInSection(
      letraRaw,
      selectedSectionIndex,
      lineIdx
    );
    if (success) {
      setSlideUndoHistory({ previousLetraRaw, sectionTitle: currentSection?.title || 'Sección' });
      setLetraRaw(updatedLetraRaw);
      setShowSplitModal(false);
    }
  };

  const handleUndoSlideBreak = () => {
    if (!canEditStructure || !slideUndoHistory) return;
    setLetraRaw(slideUndoHistory.previousLetraRaw);
    setSlideUndoHistory(null);
  };

  // Compute slides for the current section or all sections
  const slidesToPreview = useMemo(() => {
    if (activeTab === 'section') {
      if (!currentSection?.section) return [];
      return getSectionPages(currentSection.section).map((p, idx, arr) => ({
        ...p,
        totalInView: arr.length
      }));
    } else {
      // Preview all slides from all sections
      const all = [];
      sections.forEach((sec) => {
        if (!sec.section) return;
        const pages = getSectionPages(sec.section);
        pages.forEach((p) => {
          all.push({
            ...p,
            totalInView: pages.length
          });
        });
      });
      return all;
    }
  }, [activeTab, currentSection, sections]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Banner de Paso */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-zinc-900/60 border border-white/10">
        <div>
          <span className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-400">Paso 3 de 5</span>
          <h2 className="text-xl font-black text-white mt-0.5">Letra y Diapositivas 16:9</h2>
          <p className="text-zinc-400 text-xs mt-1">Escribe la letra por sección y visualiza la distribución exacta en las diapositivas de proyección.</p>
        </div>
        <div className="flex items-center gap-2">
          {onPrev && (
            <button
              type="button"
              onClick={onPrev}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs uppercase tracking-wider transition-colors"
            >
              <ArrowLeft size={16} />
              <span>Estructura</span>
            </button>
          )}
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
            >
              <span>Acordes</span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Aviso de restricción si no tiene permisos de letra */}
      {!canEditLyrics && (
        <PermissionLockNotice
          title="Letras en Solo Lectura"
          message="No dispones de permiso para modificar la letra de esta canción. Puedes consultar la distribución de diapositivas en tiempo real."
          badge="🔒 Solo lectura"
        />
      )}

      {/* Banner de Deshacer División de Diapositiva */}
      {slideUndoHistory && canEditStructure && (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 text-xs">
            <Split size={15} className="text-amber-400" />
            <span>
              Nueva diapositiva creada en: <strong>{slideUndoHistory.sectionTitle}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleUndoSlideBreak}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-black uppercase tracking-wider hover:bg-amber-400 shadow-sm active:scale-95 transition-all"
          >
            <Undo2 size={13} />
            <span>Deshacer</span>
          </button>
        </div>
      )}

      {/* Selector de Modo: Por Sección vs Toda la Canción */}
      <div className="flex items-center justify-between gap-4 p-2 rounded-2xl bg-zinc-900/40 border border-white/5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('section')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'section'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {canEditLyrics ? 'Editar por Sección' : 'Ver por Sección'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('full')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'full'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Ver Letra Completa
          </button>
        </div>

        {canEditStructure && (
          <button
            type="button"
            onClick={handleTriggerNewSlide}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold transition-all active:scale-95"
            title="Inserta una división para crear una nueva diapositiva en la proyección"
          >
            <Split size={14} className="text-amber-400" />
            <span>Nueva Diapositiva</span>
          </button>
        )}
      </div>

      {/* Carrusel de Secciones (cuando activeTab === 'section') */}
      {activeTab === 'section' && sections.length > 0 && (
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
                <span className="text-[10px] opacity-75">({sec.slideCount})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Área Principal de Trabajo: Editor a la Izquierda, Diapositivas 16:9 a la Derecha */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Editor de Texto de Letra */}
        <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 flex flex-col h-[480px]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <FileText size={14} className="text-amber-400" />
              <span>
                {activeTab === 'section'
                  ? `Letra de ${currentSection?.title || 'Sección'}`
                  : 'Letra Completa de la Canción'}
              </span>
            </span>
            <span className="text-[11px] text-zinc-500">
              {canEditLyrics ? 'Formato americano [C], [G]' : 'Solo lectura'}
            </span>
          </div>

          <textarea
            value={activeTab === 'section' ? sectionRawText : letraRaw}
            onChange={(e) => {
              if (!canEditLyrics) return;
              if (activeTab === 'section') {
                handleUpdateSectionText(e.target.value);
              } else {
                setLetraRaw(e.target.value);
              }
            }}
            readOnly={!canEditLyrics}
            placeholder={canEditLyrics ? "Escribe la letra aquí... Usa una línea en blanco para separar diapositivas." : "Sin letra en esta sección."}
            className={`flex-1 w-full p-4 rounded-2xl bg-zinc-950 border border-white/10 font-mono text-sm leading-relaxed resize-none focus:outline-none ${
              canEditLyrics
                ? 'text-white placeholder-zinc-700 focus:border-amber-500/50'
                : 'text-zinc-300 placeholder-zinc-600 bg-zinc-950/70 cursor-not-allowed border-amber-500/20'
            }`}
          />

          <div className="flex items-center gap-2 text-[11px] text-zinc-500 pt-3 border-t border-white/5 mt-3">
            <Sparkles size={13} className="text-amber-400 shrink-0" />
            <span>
              {canEditLyrics
                ? 'Separa estrofas con doble salto de línea para crear nuevas diapositivas'
                : 'Visualización de estrofas y diapositivas'}
            </span>
          </div>
        </div>

        {/* Vista Previa de Diapositivas 16:9 en Tiempo Real */}
        <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 flex flex-col h-[480px]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <Monitor size={14} className="text-amber-400" />
              <span>Diapositivas Proyector 16:9 Real ({slidesToPreview.length})</span>
            </span>
            <span className="text-[11px] text-zinc-500">Composición proporcional exacta</span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 pr-1 scrollbar-thin">
            {slidesToPreview.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-zinc-500">
                <AlertCircle size={32} className="mb-2 text-zinc-600" />
                <p className="text-xs font-bold">No hay diapositivas con texto.</p>
                <p className="text-[11px] mt-1">Escribe la letra para ver la proyección en vivo.</p>
              </div>
            ) : (
              slidesToPreview.map((page, idx) => (
                <div key={`${page.title}-${idx}`} className="relative">
                  <ProjectorSlideCanvas
                    slide={page}
                    fondoUrl={fondoUrl}
                    projectionStyle={projectionStyle}
                  />
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-zinc-950/80 border border-white/10 text-[10px] font-bold text-zinc-300 backdrop-blur-sm pointer-events-none">
                    Diapositiva {idx + 1} de {slidesToPreview.length}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal para Dividir en Diapositivas */}
      {showSplitModal && canEditStructure && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-amber-400">
                <Split size={20} />
                <h4 className="text-sm font-black uppercase tracking-wider text-white">Dividir Diapositiva</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowSplitModal(false)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Selecciona después de qué línea deseas cortar para crear una nueva diapositiva en{' '}
              <strong>"{currentSection?.title}"</strong>:
            </p>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {currentLyricLines.map((line, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleApplySplit(idx)}
                  className="w-full text-left p-3 rounded-2xl bg-zinc-900/60 hover:bg-amber-500/10 border border-white/5 hover:border-amber-500/30 text-xs font-semibold text-zinc-200 transition-all group flex items-start gap-3"
                >
                  <span className="w-6 h-6 rounded-lg bg-zinc-800 group-hover:bg-amber-500 group-hover:text-zinc-950 flex items-center justify-center text-[10px] font-black shrink-0 transition-colors">
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-mono">{line}</p>
                    <span className="text-[10px] text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      Cortar después de esta línea →
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSplitModal(false)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudioStepLetra;
