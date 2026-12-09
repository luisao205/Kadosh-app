import { Music, User, Activity, Tag, Sparkles, Sliders, ArrowRight, Check } from 'lucide-react';
import PermissionLockNotice from './PermissionLockNotice';

const METRICAS_DISPONIBLES = ['4/4', '6/8', '3/4', '2/4', '12/8'];
const CAPO_OPTIONS = [
  { value: '0', label: 'Sin Capo' },
  { value: '1', label: 'Capo 1' },
  { value: '2', label: 'Capo 2' },
  { value: '3', label: 'Capo 3' },
  { value: '4', label: 'Capo 4' },
  { value: '5', label: 'Capo 5' },
  { value: '6', label: 'Capo 6' },
  { value: '7', label: 'Capo 7' },
];

const StudioStepDatos = ({
  titulo,
  setTitulo,
  artista,
  setArtista,
  tono,
  setTono,
  bpm,
  setBpm,
  metrica = '4/4',
  setMetrica,
  capo = '0',
  setCapo,
  etiquetas = [],
  setEtiquetas,
  tonosCantantes = {},
  onOpenSingerModal,
  tonosDisponibles = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'],
  etiquetasDisponibles = ['Júbilo', 'Adoración', 'Acústico', 'Navidad', 'Ministración', 'Especial'],
  detectedKey,
  onNext,
  canEditMetadata = true,
}) => {
  const toggleEtiqueta = (tag) => {
    if (!canEditMetadata) return;
    if (etiquetas.includes(tag)) {
      setEtiquetas(etiquetas.filter((t) => t !== tag));
    } else {
      setEtiquetas([...etiquetas, tag]);
    }
  };

  const handleAdjustBpm = (delta) => {
    if (!canEditMetadata) return;
    const current = parseInt(bpm, 10) || 75;
    const next = Math.max(30, Math.min(260, current + delta));
    setBpm(String(next));
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Banner de Paso */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-zinc-900/60 border border-white/10">
        <div>
          <span className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-400">Paso 1 de 5</span>
          <h2 className="text-xl font-black text-white mt-0.5">Información Básica y Musical</h2>
          <p className="text-zinc-400 text-xs mt-1">Configura los metadatos esenciales, tonalidad, tempo y etiquetas.</p>
        </div>
        {onNext && (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
          >
            <span>Estructura</span>
            <ArrowRight size={16} />
          </button>
        )}
      </div>

      {/* Aviso de restricción si no tiene permisos de metadatos */}
      {!canEditMetadata && (
        <PermissionLockNotice
          title="Datos y Metadatos en Solo Lectura"
          message="No dispones de permiso para modificar los datos esenciales de la canción (título, artista, tono, tempo, métrica, capo o etiquetas). Puedes consultarlos en este panel."
          badge="🔒 Solo lectura"
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Columna Izquierda: Título, Artista, Tonos */}
        <div className="space-y-5">
          {/* Título de la Canción */}
          <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-2">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300">
              <Music size={14} className="text-amber-400" />
              <span>Título de la Canción *</span>
            </label>
            <input
              type="text"
              value={titulo}
              onChange={(e) => canEditMetadata && setTitulo(e.target.value)}
              disabled={!canEditMetadata}
              placeholder="Ej: Gracia Sublime Es"
              className="w-full px-4 py-3 rounded-2xl bg-zinc-950 border border-white/10 text-white placeholder-zinc-600 text-sm font-semibold focus:outline-none focus:border-amber-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          {/* Artista o Autor */}
          <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-2">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300">
              <User size={14} className="text-amber-400" />
              <span>Artista / Autor</span>
            </label>
            <input
              type="text"
              value={artista}
              onChange={(e) => canEditMetadata && setArtista(e.target.value)}
              disabled={!canEditMetadata}
              placeholder="Ej: En Espíritu y en Verdad"
              className="w-full px-4 py-3 rounded-2xl bg-zinc-950 border border-white/10 text-white placeholder-zinc-600 text-sm font-semibold focus:outline-none focus:border-amber-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          {/* Tonalidad Principal */}
          <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300">
                <Sliders size={14} className="text-amber-400" />
                <span>Tono Original</span>
              </label>
              {detectedKey?.tono && (
                <button
                  type="button"
                  onClick={() => canEditMetadata && setTono(detectedKey.tono)}
                  disabled={!canEditMetadata}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/30 text-[10px] font-black uppercase tracking-wider hover:bg-violet-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Sparkles size={11} />
                  <span>Detectado: {detectedKey.tono}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
              {tonosDisponibles.map((t) => {
                const isSelected = tono === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => canEditMetadata && setTono(t)}
                    disabled={!canEditMetadata}
                    className={`py-2 rounded-xl text-xs font-black transition-all disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-amber-500 text-zinc-950 shadow-md shadow-amber-500/30 scale-105'
                        : 'bg-zinc-950/80 hover:bg-zinc-800 text-zinc-300 border border-white/5 disabled:opacity-60'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Columna Derecha: BPM, Métrica, Capo, Cantantes */}
        <div className="space-y-5">
          {/* BPM y Métrica */}
          <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              {/* BPM */}
              <div>
                <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300 mb-2">
                  <Activity size={14} className="text-amber-400" />
                  <span>Tempo (BPM)</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={bpm}
                    onChange={(e) => canEditMetadata && setBpm(e.target.value)}
                    disabled={!canEditMetadata}
                    placeholder="75"
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-950 border border-white/10 text-white placeholder-zinc-600 text-sm font-black text-center focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => handleAdjustBpm(5)}
                      disabled={!canEditMetadata}
                      className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-[10px] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      +5
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjustBpm(-5)}
                      disabled={!canEditMetadata}
                      className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-[10px] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      -5
                    </button>
                  </div>
                </div>
              </div>

              {/* Métrica */}
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-zinc-300 mb-2">
                  Métrica
                </label>
                <select
                  value={metrica}
                  onChange={(e) => canEditMetadata && setMetrica && setMetrica(e.target.value)}
                  disabled={!canEditMetadata}
                  className="w-full px-3 py-2.5 rounded-2xl bg-zinc-950 border border-white/10 text-white text-sm font-bold focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {METRICAS_DISPONIBLES.map((m) => (
                    <option key={m} value={m} className="bg-zinc-900">
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Capo */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-zinc-300 mb-2">
                Capo / Cejilla
              </label>
              <select
                value={capo}
                onChange={(e) => canEditMetadata && setCapo && setCapo(e.target.value)}
                disabled={!canEditMetadata}
                className="w-full px-4 py-2.5 rounded-2xl bg-zinc-950 border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {CAPO_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value} className="bg-zinc-900">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Etiquetas */}
          <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 space-y-3">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300">
              <Tag size={14} className="text-amber-400" />
              <span>Etiquetas de Categoría</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {etiquetasDisponibles.map((tag) => {
                const isSelected = etiquetas.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleEtiqueta(tag)}
                    disabled={!canEditMetadata}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/20'
                        : 'bg-zinc-950 text-zinc-400 border border-white/5 hover:border-white/20 disabled:opacity-60'
                    }`}
                  >
                    {isSelected && <Check size={12} />}
                    <span>{tag}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tonos por Cantante */}
          {onOpenSingerModal && (
            <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-zinc-300">Tonos por Cantante</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {Object.keys(tonosCantantes).length > 0
                    ? `${Object.keys(tonosCantantes).length} cantante(s) asignado(s)`
                    : 'Sin tonos alternativos asignados'}
                </p>
              </div>
              <button
                type="button"
                onClick={canEditMetadata ? onOpenSingerModal : undefined}
                disabled={!canEditMetadata}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Configurar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StudioStepDatos;
