import { useState, useRef, useLayoutEffect, useMemo } from 'react';
import { Maximize2, ZoomIn, Repeat, Sparkles } from 'lucide-react';

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;

const PRESET_STYLES = {
  clean: {
    className: 'uppercase drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)] font-black tracking-tight',
    lineHeight: 1.08,
  },
  cinematic: {
    className: 'uppercase tracking-[0.08em] drop-shadow-[0_8px_30px_rgba(0,0,0,0.95)] font-black',
    lineHeight: 1.15,
  },
  worship: {
    className: 'normal-case tracking-normal drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)] font-black',
    lineHeight: 1.12,
  },
  impact: {
    className: 'uppercase font-black tracking-tighter drop-shadow-[0_10px_40px_rgba(0,0,0,1)]',
    lineHeight: 1.02,
  },
  minimal: {
    className: 'normal-case tracking-normal drop-shadow-none font-bold',
    lineHeight: 1.2,
  },
};

const ProjectorSlideCanvas = ({
  slide,
  fondoUrl,
  projectionStyle = { preset: 'clean', backgroundTreatment: 'auto' },
  onOpenZoom,
  onToggleFullscreen,
  showActions = true,
  className = '',
}) => {
  const containerRef = useRef(null);
  const [scale, setScale] = useState(0.5);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateScale = () => {
      const width = container.clientWidth || 320;
      setScale(width / LOGICAL_WIDTH);
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(container);
    window.addEventListener('resize', updateScale);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  const lines = useMemo(() => {
    if (!slide) return [];
    if (Array.isArray(slide.lines)) return slide.lines.filter(Boolean);
    if (slide.texto) return slide.texto.split('\n').map((l) => l.trim()).filter(Boolean);
    if (Array.isArray(slide.lineas)) {
      return slide.lineas.map((line) =>
        line
          .map((w) => w.map((s) => (s.texto === '\u00A0' ? '' : s.texto)).join(''))
          .join(' ')
          .trim()
      ).filter(Boolean);
    }
    return [];
  }, [slide]);

  // Compute proportional font size for logical 1280x720 canvas
  const fontSize = useMemo(() => {
    const lineCount = Math.max(1, lines.length);
    const maxLineChars = Math.max(1, ...lines.map((l) => l.length));

    // Base height calculation: 720px height with padding gives ~500px usable height
    let sizeByHeight = Math.floor(480 / (lineCount * 1.25));
    // Base width calculation: 1280px width with padding gives ~1050px usable width
    let sizeByWidth = Math.floor(1050 / (maxLineChars * 0.62));

    let calculated = Math.min(sizeByHeight, sizeByWidth);
    // Clamp between 38px and 92px for optimal stage readability
    return Math.max(38, Math.min(92, calculated));
  }, [lines]);

  const preset = PRESET_STYLES[projectionStyle?.preset] || PRESET_STYLES.clean;

  return (
    <div
      ref={containerRef}
      className={`relative aspect-video w-full overflow-hidden bg-black rounded-2xl border border-white/10 shadow-2xl select-none group ${className}`}
    >
      {/* Logical 1280x720 Canvas Scaled Proportionally */}
      <div
        style={{
          width: `${LOGICAL_WIDTH}px`,
          height: `${LOGICAL_HEIGHT}px`,
          transform: `translate(-50%, -50%) scale(${scale})`,
          position: 'absolute',
          top: '50%',
          left: '50%',
          transformOrigin: 'center center',
        }}
        className="overflow-hidden bg-zinc-950 flex flex-col justify-between"
      >
        {/* Background Image / Video */}
        {fondoUrl && (
          <div className="absolute inset-0 z-0">
            {fondoUrl.match(/\.(mp4|webm|mov)(\?.*)?$/i) ? (
              <video
                src={fondoUrl}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={fondoUrl}
                alt="Fondo de proyección"
                className="w-full h-full object-cover"
              />
            )}
          </div>
        )}

        {/* Auto Background Treatment Overlay */}
        {projectionStyle?.backgroundTreatment === 'auto' && (
          <div className="absolute inset-0 z-[1] bg-black/35 pointer-events-none" />
        )}

        {/* Slide Header Watermark (Logical 1280x720 coordinates) */}
        <div className="relative z-10 w-full flex items-center justify-between px-16 pt-10">
          <div className="flex items-center gap-3">
            <span className="px-4 py-1.5 rounded-xl bg-black/60 backdrop-blur-md text-zinc-300 border border-white/15 text-lg font-black uppercase tracking-wider shadow-lg">
              {slide?.sectionTitle || slide?.titulo || slide?.title || 'KADOSH PROYECCIÓN'}
              {slide?.pageCount > 1
                ? ` • ${slide.pageIndex !== undefined ? slide.pageIndex + 1 : 1}/${slide.pageCount}`
                : ''}
            </span>
            {slide?.cues && slide.cues.length > 0 && (
              <span className="px-3.5 py-1.5 rounded-xl bg-violet-500/20 text-violet-200 border border-violet-500/30 text-base font-bold flex items-center gap-1.5">
                <Sparkles size={16} />
                <span>{slide.cues[0]}</span>
              </span>
            )}
          </div>

          {slide?.repetition && (
            <span className="px-4 py-1.5 rounded-xl bg-amber-500/30 text-amber-200 border border-amber-500/40 text-lg font-black flex items-center gap-2 shadow-lg">
              <Repeat size={18} />
              <span>{slide.repeatCount || 2}x</span>
            </span>
          )}
        </div>

        {/* Central Projection Lyrics (Exact proportional layout) */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-16 py-6">
          <div
            className={`w-full max-w-[1120px] space-y-3 ${preset.className}`}
            style={{
              lineHeight: preset.lineHeight,
              fontSize: `${fontSize}px`,
            }}
          >
            {lines.length > 0 ? (
              lines.map((line, idx) => (
                <p
                  key={idx}
                  className="text-white drop-shadow-[0_10px_35px_rgba(0,0,0,0.95)] whitespace-pre-wrap"
                  style={{
                    WebkitTextStroke: '2px rgba(0,0,0,0.85)',
                    paintOrder: 'stroke fill',
                  }}
                >
                  {line}
                </p>
              ))
            ) : (
              <p className="text-zinc-500 text-3xl font-bold italic">
                (Sección instrumental o de ministración)
              </p>
            )}
          </div>
        </div>

        {/* Slide Footer */}
        <div className="relative z-10 w-full flex justify-between items-center px-16 pb-8 text-zinc-400 text-base font-bold">
          <span>KADOSH 16:9 PROJECTION</span>
          <span>{slide?.repeatValidation?.valid === false ? 'Aviso: Repetición incompleta' : ''}</span>
        </div>
      </div>

      {/* Floating Action Controls on Hover / Touch */}
      {showActions && (
        <div className="absolute top-2 right-2 z-30 flex items-center gap-1.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
          {onOpenZoom && (
            <button
              type="button"
              onClick={onOpenZoom}
              className="p-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-200 border border-white/10 shadow-lg text-xs font-bold flex items-center gap-1 active:scale-95 transition-all"
              title="Ampliar diapositiva en pantalla grande"
            >
              <ZoomIn size={14} className="text-amber-400" />
              <span className="hidden sm:inline">Ampliar</span>
            </button>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-200 border border-white/10 shadow-lg text-xs font-bold flex items-center gap-1 active:scale-95 transition-all"
              title="Ver en pantalla completa con orientación horizontal"
            >
              <Maximize2 size={14} className="text-amber-400" />
              <span className="hidden sm:inline">Pantalla Completa</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default ProjectorSlideCanvas;
