import { useState, useMemo, useRef } from 'react';
import {
  Monitor,
  Music2,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Save,
  X,
  Maximize2,
  ZoomIn,
  Repeat,
  Sparkles,
  Info,
  Lock
} from 'lucide-react';
import { getSectionPages } from '../../../utils/songParser';
import ProjectorSlideCanvas from './ProjectorSlideCanvas';
import PermissionLockNotice from './PermissionLockNotice';

const StudioStepVistaPrevia = ({
  titulo,
  artista,
  tono,
  bpm,
  sections = [],
  fondoUrl,
  projectionStyle,
  onPrev,
  onSave,
  isSaving,
  isDirty,
  canEditAny = true,
}) => {
  const [previewMode, setPreviewMode] = useState('congregation'); // 'congregation' | 'musicians'
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const fullscreenContainerRef = useRef(null);

  // Flatten all slides for congregation presentation
  const allSlides = useMemo(() => {
    const list = [];
    sections.forEach((sec, sIdx) => {
      if (!sec.section) return;
      const pages = getSectionPages(sec.section);
      pages.forEach((page, pIdx) => {
        const textLines = (page.lineas || [])
          .map((line) =>
            line
              .map((w) => w.map((s) => (s.texto === '\u00A0' ? '' : s.texto)).join(''))
              .join(' ')
              .trim()
          )
          .filter(Boolean);

        list.push({
          sectionTitle: page.title,
          sectionIndex: sIdx,
          pageIndex: pIdx,
          pageCount: pages.length,
          repetition: page.repetition,
          repeatCount: page.repeatCount,
          cues: page.cues || [],
          lines: textLines,
        });
      });
    });
    return list;
  }, [sections]);

  const currentSlide = allSlides[activeSlideIndex] || allSlides[0] || null;

  const handlePrevSlide = () => {
    setActiveSlideIndex((prev) => Math.max(0, prev - 1));
  };

  const handleNextSlide = () => {
    setActiveSlideIndex((prev) => Math.min(allSlides.length - 1, prev + 1));
  };

  const handleToggleFullscreen = () => {
    const el = fullscreenContainerRef.current;
    if (!el) return;

    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Banner de Paso — Renombrado a "Vista previa final" con aclaración de simulación */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-3xl bg-zinc-900/60 border border-white/10">
        <div>
          <span className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-400">Paso 5 de 5</span>
          <h2 className="text-xl font-black text-white mt-0.5">Vista previa final</h2>
          <p className="text-zinc-400 text-xs mt-1">
            Simulación visual exacta de la pantalla 16:9 y retorno de músicos. Guardar canción guarda los cambios en la base de datos, no proyecta en vivo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onPrev && (
            <button
              type="button"
              onClick={onPrev}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs uppercase tracking-wider transition-colors"
            >
              <ArrowLeft size={16} />
              <span>Acordes</span>
            </button>
          )}

          {onSave && (
            <button
              type="button"
              onClick={canEditAny ? onSave : undefined}
              disabled={isSaving || !canEditAny}
              title={!canEditAny ? "No dispones de permisos para guardar cambios en esta canción" : "Guardar cambios en base de datos"}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg transition-all ${
                !canEditAny
                  ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed border border-white/5 shadow-none'
                  : 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white shadow-emerald-500/20 active:scale-95 disabled:opacity-50'
              }`}
            >
              {!canEditAny ? <Lock size={15} /> : <Save size={16} />}
              <span>{isSaving ? 'Guardando...' : !canEditAny ? 'Solo Consulta' : 'Guardar Canción'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Aviso de restricción si no tiene ningún permiso de edición */}
      {!canEditAny && (
        <PermissionLockNotice
          title="Modo Consulta"
          message="Estás visualizando la canción en modo consulta. No dispones de permisos de edición, por lo que la función de guardar está deshabilitada."
          badge="🔒 Consulta"
        />
      )}

      {/* Switcher de Modos de Vista Previa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-2xl bg-zinc-900/40 border border-white/5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewMode('congregation')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              previewMode === 'congregation'
                ? 'bg-amber-500 text-zinc-950 shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Monitor size={15} />
            <span>Proyector 16:9 Real</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode('musicians')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              previewMode === 'musicians'
                ? 'bg-amber-500 text-zinc-950 shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Music2 size={15} />
            <span>Retorno de Músicos</span>
          </button>
        </div>

        <div className="text-xs font-bold text-zinc-400 flex items-center gap-3 px-2">
          {titulo && <span className="text-white truncate max-w-[200px]">{titulo}{artista ? ` • ${artista}` : ''}</span>}
          {tono && <span>Tono: <strong className="text-white">{tono}</strong></span>}
          {bpm && <span>BPM: <strong className="text-white">{bpm}</strong></span>}
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${isDirty ? 'bg-amber-500/10 text-amber-300 border border-amber-500/20' : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'}`}>
            {isDirty ? 'Sin guardar' : 'Guardado'}
          </span>
        </div>
      </div>

      {/* Aclaración de Simulación para Operadores Multimedia */}
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-900/30 border border-white/5 text-[11px] text-zinc-400">
        <Info size={14} className="text-amber-400 shrink-0" />
        <span>
          <strong>Simulación en vivo</strong>: La composición 16:9 conserva exactamente la distribución, saltos y proporciones que saldrán en las pantallas públicas de la iglesia.
        </span>
      </div>

      {/* MODO A: Proyector Congregación (16:9) Real */}
      {previewMode === 'congregation' && (
        <div className="space-y-4" ref={fullscreenContainerRef}>
          {allSlides.length === 0 ? (
            <div className="p-12 text-center text-zinc-500 rounded-3xl bg-zinc-900/30 border border-white/5">
              No hay diapositivas con texto para proyectar.
            </div>
          ) : (
            <>
              {/* Pantalla 16:9 con Proyección Real Proporcional */}
              <div className="relative">
                <ProjectorSlideCanvas
                  slide={currentSlide}
                  fondoUrl={fondoUrl}
                  projectionStyle={projectionStyle}
                  onOpenZoom={() => setIsZoomOpen(true)}
                  onToggleFullscreen={handleToggleFullscreen}
                />
              </div>

              {/* Barra de Navegación de Diapositivas */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-900/60 border border-white/5 text-xs text-zinc-400">
                <div className="flex items-center gap-2">
                  <span className="font-bold">
                    Diapositiva <strong className="text-white">{activeSlideIndex + 1}</strong> de{' '}
                    <strong className="text-white">{allSlides.length}</strong>
                  </span>
                  {currentSlide?.sectionTitle && (
                    <span className="hidden sm:inline px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-black uppercase">
                      {currentSlide.sectionTitle}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsZoomOpen(true)}
                    className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors flex items-center gap-1.5 font-bold text-xs"
                    title="Ampliar diapositiva"
                  >
                    <ZoomIn size={14} />
                    <span className="hidden sm:inline">Ampliar</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors flex items-center gap-1.5 font-bold text-xs"
                    title="Pantalla Completa"
                  >
                    <Maximize2 size={14} />
                    <span className="hidden sm:inline">Pantalla Completa</span>
                  </button>

                  <div className="h-4 w-px bg-white/10 mx-1" />

                  <button
                    type="button"
                    onClick={handlePrevSlide}
                    disabled={activeSlideIndex === 0}
                    className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white transition-colors"
                    title="Diapositiva anterior"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextSlide}
                    disabled={activeSlideIndex === allSlides.length - 1}
                    className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white transition-colors"
                    title="Siguiente diapositiva"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              {/* Tira de Miniaturas de Diapositivas */}
              <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none pt-1">
                {allSlides.map((slide, sIdx) => {
                  const isCurrent = activeSlideIndex === sIdx;
                  return (
                    <button
                      key={sIdx}
                      type="button"
                      onClick={() => setActiveSlideIndex(sIdx)}
                      className={`flex-shrink-0 w-36 aspect-video rounded-xl p-2.5 text-left border flex flex-col justify-between transition-all ${
                        isCurrent
                          ? 'bg-zinc-900 border-amber-500 ring-2 ring-amber-500/30 scale-105'
                          : 'bg-zinc-950 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <span className="text-[9px] font-black uppercase text-zinc-400 truncate">
                        {slide.sectionTitle}
                      </span>
                      <p className="text-[10px] text-zinc-300 font-bold line-clamp-2">
                        {slide.lines[0] || '(Instrumental)'}
                      </p>
                      <span className="text-[8px] text-zinc-600 font-bold text-right">
                        #{sIdx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODO B: Retorno de Músicos */}
      {previewMode === 'musicians' && (
        <div className="space-y-6">
          {sections.map((sec, secIdx) => {
            const isFirst = secIdx === 0;
            const nextSec = sections[secIdx + 1] || null;

            return (
              <div
                key={secIdx}
                className={`p-5 sm:p-6 rounded-3xl border transition-all ${
                  isFirst
                    ? 'bg-zinc-950 border-amber-500/40 shadow-xl'
                    : 'bg-zinc-900/40 border-white/5'
                }`}
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${sec.meta?.style?.badge || 'bg-zinc-700 text-white'}`}>
                      {sec.title}
                    </span>
                    {sec.repetition && (
                      <span className="text-xs font-bold text-amber-400 flex items-center gap-1">
                        <Repeat size={12} />
                        <span>{sec.repeatCount}x</span>
                      </span>
                    )}
                  </div>

                  {/* Anticipación SIGUIENTE (Integración Fase 2) */}
                  {nextSec && isFirst && (
                    <div className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 text-xs flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">SIGUIENTE:</span>
                      <span className="font-bold text-white">{nextSec.title}</span>
                    </div>
                  )}
                </div>

                {/* Acordes sobre letra con iconos limpios */}
                <div className="space-y-4">
                  {(sec.section?.items || []).map((item, iIdx) => {
                    if (item.type === 'blank') return <div key={iIdx} className="h-2" />;
                    if (item.type === 'cue') {
                      return (
                        <div key={iIdx} className="text-xs font-bold text-violet-400 italic flex items-center gap-1.5">
                          <Sparkles size={13} />
                          <span>{item.text}</span>
                        </div>
                      );
                    }
                    if (item.type === 'lyrics' && item.line) {
                      return (
                        <div key={iIdx} className="flex flex-wrap items-end gap-x-3 gap-y-2">
                          {item.line.map((palabra, wIdx) => (
                            <div key={wIdx} className="flex items-end">
                              {palabra.map((silaba, sIdx) => (
                                <div key={sIdx} className="inline-flex flex-col items-start">
                                  <span className="min-h-[1.2rem] text-xs font-black text-amber-400">
                                    {silaba.acorde || ''}
                                  </span>
                                  <span className="text-sm font-extrabold text-white">
                                    {silaba.texto}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL ZOOM: Vista Ampliada 16:9 */}
      {isZoomOpen && currentSlide && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-md p-4 sm:p-8 animate-in fade-in duration-200">
          <div className="relative w-full max-w-5xl flex flex-col items-center gap-4">
            <div className="w-full flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-xl bg-zinc-800 text-xs font-black uppercase text-amber-400">
                  Vista Ampliada 16:9
                </span>
                <span className="text-xs text-zinc-400">
                  Diapositiva {activeSlideIndex + 1} de {allSlides.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsZoomOpen(false)}
                className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                title="Cerrar vista ampliada"
              >
                <X size={20} />
              </button>
            </div>

            <div className="w-full">
              <ProjectorSlideCanvas
                slide={currentSlide}
                fondoUrl={fondoUrl}
                projectionStyle={projectionStyle}
                showActions={false}
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handlePrevSlide}
                disabled={activeSlideIndex === 0}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white font-bold text-xs uppercase transition-colors flex items-center gap-1"
              >
                <ChevronLeft size={16} />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={handleNextSlide}
                disabled={activeSlideIndex === allSlides.length - 1}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white font-bold text-xs uppercase transition-colors flex items-center gap-1"
              >
                <span>Siguiente</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudioStepVistaPrevia;
