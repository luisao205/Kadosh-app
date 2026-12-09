import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Mic2,
  Music,
  Search,
  X,
  Check,
  RotateCcw,
  Sparkles,
  UserCheck,
  User,
  ArrowRight,
  ArrowLeft,
  SlidersHorizontal,
  CheckCircle2,
  HelpCircle,
  AlertCircle,
  ChevronRight
} from 'lucide-react';
import { calcularOffsetSemitonos, normalizarNota } from '../../utils/musicCore';

const TONOS_KADOSH = [
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'
];

// Tonos agrupados en escala natural y alteraciones para el selector rápido
const NATURAL_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const ACCIDENTAL_KEYS = ['C#', 'Db', 'D#', 'Eb', 'F#', 'Gb', 'G#', 'Ab', 'A#', 'Bb'];

// Helper para avatar de iniciales con color consistente
const getInitials = (name = '') => {
  const parts = String(name || '').trim().split(/\s+/);
  if (!parts.length || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

const getAvatarBg = (name = '') => {
  const colors = [
    'from-amber-500/30 to-orange-500/20 text-amber-300 border-amber-500/30',
    'from-blue-500/30 to-cyan-500/20 text-blue-300 border-blue-500/30',
    'from-emerald-500/30 to-teal-500/20 text-emerald-300 border-emerald-500/30',
    'from-purple-500/30 to-pink-500/20 text-purple-300 border-purple-500/30',
    'from-rose-500/30 to-red-500/20 text-rose-300 border-rose-500/30'
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash + name.charCodeAt(i)) % colors.length;
  }
  return colors[hash];
};

const SingerToneModal = ({
  isOpen = false,
  onClose,
  songTitle = '',
  originalKey = 'C',
  tonosCantantes = {},
  onApply,
  teamMembers = [],
  allSingers = [],
  tonosDisponibles = TONOS_KADOSH
}) => {
  // Estado borrador local (aislado: solo se confirma al presionar Aplicar)
  const [draftTones, setDraftTones] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'singers' | 'assigned'
  const [selectedMemberName, setSelectedMemberName] = useState(null);
  const [mobileTab, setMobileTab] = useState('list'); // 'list' | 'tone'
  const [imageErrors, setImageErrors] = useState({});
  const searchInputRef = useRef(null);

  const handleImageError = (key) => {
    setImageErrors(prev => ({ ...prev, [key]: true }));
  };

  // Inicializar borrador al abrir modal
  useEffect(() => {
    if (isOpen) {
      const initial = { ...tonosCantantes };
      setDraftTones(initial);
      setSearchQuery('');
      setFilterMode('all');
      setMobileTab('list');

      // Seleccionar por defecto el primer cantante con tono, o el primer cantante disponible
      const firstWithTone = Object.keys(initial)[0];
      if (firstWithTone) {
        setSelectedMemberName(firstWithTone);
      } else {
        setSelectedMemberName(null);
      }
    }
  }, [isOpen, tonosCantantes]);

  // Listener para cerrar con Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Normalizar la lista unificada de personas combinando usuarios reales y asignaciones previas
  const unifiedMembers = useMemo(() => {
    const memberMap = new Map();

    // 1. Agregar usuarios registrados en Firestore
    (teamMembers || []).forEach(u => {
      const name = String(u.nombre || u.displayName || u.email || '').trim();
      if (!name) return;
      const instrumentos = Array.isArray(u.instrumentos) ? u.instrumentos : [];
      const isVocal = instrumentos.some(i => i.toLowerCase().includes('voz') || i.toLowerCase().includes('coro'));
      
      memberMap.set(name.toLowerCase(), {
        id: u.id || u.uid || name,
        name: name,
        email: u.email || '',
        photoURL: u.fotoUrl || u.photoURL || u.avatarUrl || u.avatar || null,
        rol: u.rol || 'miembro',
        instrumentos,
        isVocal
      });
    });

    // 2. Agregar cualquier cantante asignado previamente que no esté en usuarios
    const allKnownNames = new Set([
      ...(allSingers || []),
      ...Object.keys(draftTones)
    ]);

    allKnownNames.forEach(name => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!memberMap.has(key)) {
        memberMap.set(key, {
          id: `legacy-${clean}`,
          name: clean,
          email: '',
          photoURL: null,
          rol: 'cantante',
          instrumentos: ['Voz Principal'],
          isVocal: true
        });
      }
    });

    // Ordenar: Voces primero, luego alfabéticamente
    return Array.from(memberMap.values()).sort((a, b) => {
      if (a.isVocal && !b.isVocal) return -1;
      if (!a.isVocal && b.isVocal) return 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [teamMembers, allSingers, draftTones]);

  // Filtrado reactivo por buscador y tabs
  const filteredMembers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return unifiedMembers.filter(m => {
      // Filtro de búsqueda
      if (query) {
        const matchesName = m.name.toLowerCase().includes(query);
        const matchesInst = m.instrumentos.some(i => i.toLowerCase().includes(query));
        const matchesRole = m.rol.toLowerCase().includes(query);
        if (!matchesName && !matchesInst && !matchesRole) return false;
      }

      // Filtro de tab
      const isAssigned = draftTones[m.name] !== undefined;
      if (filterMode === 'singers' && !m.isVocal) return false;
      if (filterMode === 'assigned' && !isAssigned) return false;

      return true;
    });
  }, [unifiedMembers, searchQuery, filterMode, draftTones]);

  // Si no hay miembro seleccionado pero la lista filtrada tiene elementos, seleccionar el primero
  useEffect(() => {
    if (!selectedMemberName && filteredMembers.length > 0) {
      setSelectedMemberName(filteredMembers[0].name);
    }
  }, [filteredMembers, selectedMemberName]);

  // Miembro actualmente seleccionado en el panel de detalle
  const activeMember = useMemo(() => {
    if (!selectedMemberName) return null;
    return unifiedMembers.find(m => m.name.toLowerCase() === selectedMemberName.toLowerCase()) || {
      id: `manual-${selectedMemberName}`,
      name: selectedMemberName,
      instrumentos: ['Voz Principal'],
      isVocal: true
    };
  }, [unifiedMembers, selectedMemberName]);

  // Cálculo de cambios pendientes respecto a la versión inicial
  const pendingChangesCount = useMemo(() => {
    const originalKeys = Object.keys(tonosCantantes);
    const draftKeys = Object.keys(draftTones);
    let changes = 0;

    for (const key of draftKeys) {
      if (tonosCantantes[key] !== draftTones[key]) changes++;
    }
    for (const key of originalKeys) {
      if (draftTones[key] === undefined) changes++;
    }
    return changes;
  }, [tonosCantantes, draftTones]);

  // Manejo de alternancia de asignación (Checkbox)
  const handleToggleMember = (name) => {
    setDraftTones(prev => {
      const next = { ...prev };
      if (next[name] !== undefined) {
        delete next[name];
      } else {
        // Al marcar, asignar por defecto la tonalidad original de la canción
        next[name] = originalKey || 'C';
      }
      return next;
    });
    setSelectedMemberName(name);
  };

  // Asignar una tonalidad específica al miembro activo
  const handleSetToneForActiveMember = (tone) => {
    if (!activeMember) return;
    setDraftTones(prev => ({
      ...prev,
      [activeMember.name]: tone
    }));
  };

  // Quitar la asignación del miembro activo
  const handleRemoveToneForActiveMember = () => {
    if (!activeMember) return;
    setDraftTones(prev => {
      const next = { ...prev };
      delete next[activeMember.name];
      return next;
    });
  };

  // Confirmar y aplicar al formulario padre
  const handleConfirm = () => {
    onApply?.(draftTones);
    onClose?.();
  };

  // Descartar cambios
  const handleCancel = () => {
    onClose?.();
  };

  if (!isOpen) return null;

  const currentActiveTone = activeMember ? draftTones[activeMember.name] : null;
  const isCurrentActiveAssigned = currentActiveTone !== undefined;

  // Cálculo de semitonos del tono del cantante respecto al original
  const offsetSemitonos = currentActiveTone && originalKey
    ? calcularOffsetSemitonos(originalKey, currentActiveTone)
    : 0;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] sm:max-h-[85vh] bg-zinc-950 border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-white animate-in zoom-in-95 duration-200">
        {/* ========================================================= */}
        {/* CABECERA (Header)                                         */}
        {/* ========================================================= */}
        <div className="px-5 py-4 border-b border-white/10 bg-zinc-900/50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 shadow-sm">
              <Mic2 size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-black text-white tracking-wide truncate">
                  Tonalidades por Cantante
                </h3>
                {songTitle && (
                  <span className="hidden sm:inline-block text-xs font-bold text-zinc-400 truncate max-w-[200px]">
                    — {songTitle}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-xs">
                <span className="text-zinc-400">
                  Tono Original:{' '}
                  <strong className="text-amber-400 font-black px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20">
                    {originalKey || 'C'}
                  </strong>
                </span>
                <span className="text-zinc-600">•</span>
                <span className="text-emerald-400 font-bold">
                  {Object.keys(draftTones).length} cantante(s) asignado(s)
                </span>
                {pendingChangesCount > 0 && (
                  <>
                    <span className="text-zinc-600">•</span>
                    <span className="text-amber-400 font-medium">
                      ({pendingChangesCount} sin confirmar)
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
            title="Cerrar (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        {/* ========================================================= */}
        {/* BARRA DE TABS PARA MÓVILES (< md)                         */}
        {/* ========================================================= */}
        <div className="md:hidden flex border-b border-white/10 bg-zinc-900/60 p-1.5 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('list')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              mobileTab === 'list'
                ? 'bg-amber-500 text-zinc-950 font-black shadow-sm'
                : 'text-zinc-400 hover:text-white bg-zinc-900/50'
            }`}
          >
            <UserCheck size={14} />
            <span>1. Cantantes ({Object.keys(draftTones).length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('tone')}
            disabled={!activeMember}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 ${
              mobileTab === 'tone'
                ? 'bg-amber-500 text-zinc-950 font-black shadow-sm'
                : 'text-zinc-400 hover:text-white bg-zinc-900/50'
            }`}
          >
            <Music size={14} />
            <span className="truncate">
              2. Tono {activeMember ? `(${activeMember.name.split(' ')[0]})` : ''}
            </span>
          </button>
        </div>

        {/* ========================================================= */}
        {/* CUERPO DEL MODAL (Layout de 2 columnas)                   */}
        {/* ========================================================= */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
          {/* ------------------------------------------------------- */}
          {/* COLUMNA IZQUIERDA: Buscador y Lista de Integrantes (5/12)*/}
          {/* ------------------------------------------------------- */}
          <div className={`${mobileTab === 'list' ? 'flex' : 'hidden'} md:flex md:col-span-6 lg:col-span-5 border-r border-white/5 flex-col min-h-0 bg-zinc-950/60`}>
            {/* Buscador de personas */}
            <div className="p-3.5 border-b border-white/5 space-y-2.5">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nombre o instrumento..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-zinc-900/90 border border-white/10 text-xs text-white placeholder-zinc-500 font-medium focus:outline-none focus:border-amber-500/60 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Filtros rápidos (Pills) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all shrink-0 ${
                    filterMode === 'all'
                      ? 'bg-white text-zinc-950 font-black'
                      : 'bg-zinc-900 text-zinc-400 hover:text-white border border-white/5'
                  }`}
                >
                  Todos ({unifiedMembers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('singers')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all shrink-0 ${
                    filterMode === 'singers'
                      ? 'bg-amber-500 text-zinc-950 font-black'
                      : 'bg-zinc-900 text-zinc-400 hover:text-white border border-white/5'
                  }`}
                >
                  Voces / Coros ({unifiedMembers.filter(m => m.isVocal).length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('assigned')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all shrink-0 ${
                    filterMode === 'assigned'
                      ? 'bg-emerald-500 text-zinc-950 font-black'
                      : 'bg-zinc-900 text-zinc-400 hover:text-white border border-white/5'
                  }`}
                >
                  Asignados ({Object.keys(draftTones).length})
                </button>
              </div>
            </div>

            {/* Lista con scroll */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1 divide-y divide-white/[0.02]">
              {filteredMembers.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <User className="w-8 h-8 mx-auto text-zinc-600" />
                  <p className="text-xs text-zinc-400 font-medium">No se encontraron integrantes</p>
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-xs text-amber-400 font-bold hover:underline"
                    >
                      Limpiar búsqueda
                    </button>
                  )}
                </div>
              ) : (
                filteredMembers.map((member) => {
                  const isAssigned = draftTones[member.name] !== undefined;
                  const assignedTone = draftTones[member.name];
                  const isFocused = selectedMemberName?.toLowerCase() === member.name.toLowerCase();
                  const memberKey = member.id || member.name;
                  const hasPhoto = Boolean(member.photoURL) && !imageErrors[memberKey];

                  return (
                    <div
                      key={memberKey}
                      onClick={() => {
                        setSelectedMemberName(member.name);
                        setMobileTab('tone');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedMemberName(member.name);
                          setMobileTab('tone');
                        }
                      }}
                      className={`group min-h-[54px] p-2.5 sm:p-3 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-all border select-none ${
                        isFocused
                          ? 'bg-amber-500/15 border-amber-500/50 shadow-md ring-1 ring-amber-500/30'
                          : isAssigned
                            ? 'bg-zinc-900/80 hover:bg-zinc-900 border-amber-500/25 hover:border-amber-500/40'
                            : 'bg-zinc-950/40 hover:bg-zinc-900/50 border-white/5 hover:border-white/10'
                      }`}
                    >
                      {/* Checkbox interactivo, Avatar y Datos */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {/* Botón interactivo de asignación (Touch target >= 44px) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleMember(member.name);
                          }}
                          className="w-11 h-11 sm:w-9 sm:h-9 -ml-1 sm:ml-0 rounded-xl flex items-center justify-center transition-all shrink-0 hover:bg-white/5 active:scale-90"
                          title={isAssigned ? `Quitar tonalidad de ${member.name}` : `Asignar tonalidad a ${member.name}`}
                          aria-label={isAssigned ? `Quitar tonalidad de ${member.name}` : `Asignar tonalidad a ${member.name}`}
                        >
                          {isAssigned ? (
                            <div className="w-5 h-5 rounded-lg bg-amber-500 text-zinc-950 flex items-center justify-center font-black shadow-sm shadow-amber-500/30">
                              <Check size={13} strokeWidth={3} />
                            </div>
                          ) : (
                            <div className="w-5 h-5 rounded-lg border-2 border-zinc-700 bg-zinc-900/90 group-hover:border-amber-500/60 transition-colors" />
                          )}
                        </button>

                        {/* Avatar con foto o iniciales con fallback onError */}
                        {hasPhoto ? (
                          <img
                            src={member.photoURL}
                            alt={member.name}
                            onError={() => handleImageError(memberKey)}
                            className="w-9 h-9 rounded-full object-cover border border-white/10 shrink-0"
                          />
                        ) : (
                          <div
                            className={`w-9 h-9 rounded-full bg-gradient-to-br flex items-center justify-center font-black text-xs border shrink-0 ${getAvatarBg(
                              member.name
                            )}`}
                          >
                            {getInitials(member.name)}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                            <span className="truncate">{member.name}</span>
                            {member.isVocal && (
                              <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                                Voz
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {member.instrumentos.length > 0
                              ? member.instrumentos.join(', ')
                              : member.rol}
                          </p>
                        </div>
                      </div>

                      {/* Badge de Tonalidad Asignada y Chevron */}
                      <div className="shrink-0 flex items-center gap-2">
                        {isAssigned ? (
                          <div className="flex items-center gap-1">
                            <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-zinc-950 font-black text-xs shadow-sm shadow-amber-500/20">
                              {assignedTone}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium text-zinc-500 px-1">
                            Sin tono
                          </span>
                        )}
                        <ChevronRight
                          size={15}
                          className={`transition-transform ${
                            isFocused ? 'translate-x-0.5 text-amber-400' : 'text-zinc-600 group-hover:text-zinc-400'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* ------------------------------------------------------- */}
          {/* COLUMNA DERECHA: Selector Profesional de Tono (7/12)   */}
          {/* ------------------------------------------------------- */}
          <div className={`${mobileTab === 'tone' ? 'flex' : 'hidden'} md:flex md:col-span-6 lg:col-span-7 flex-col min-h-0 bg-zinc-900/30 overflow-y-auto p-4 sm:p-6 space-y-4`}>
            {/* Botón Volver a la Lista en móviles */}
            <button
              type="button"
              onClick={() => setMobileTab('list')}
              className="md:hidden flex items-center gap-1.5 text-xs text-amber-400 font-bold hover:underline mb-1 self-start"
            >
              <ArrowLeft size={14} />
              <span>← Volver a lista de cantantes</span>
            </button>
            {activeMember ? (
              <>
                {/* Tarjeta del Miembro Activo */}
                <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {activeMember.photoURL ? (
                      <img
                        src={activeMember.photoURL}
                        alt={activeMember.name}
                        className="w-11 h-11 rounded-2xl object-cover border border-white/10"
                      />
                    ) : (
                      <div
                        className={`w-11 h-11 rounded-2xl bg-gradient-to-br flex items-center justify-center font-black text-sm border shadow-sm ${getAvatarBg(
                          activeMember.name
                        )}`}
                      >
                        {getInitials(activeMember.name)}
                      </div>
                    )}
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                        Configurando para:
                      </span>
                      <h4 className="text-sm font-black text-white">{activeMember.name}</h4>
                      <p className="text-[11px] text-zinc-400">
                        {activeMember.instrumentos?.join(', ') || activeMember.rol}
                      </p>
                    </div>
                  </div>

                  {/* Estado de Asignación */}
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    {isCurrentActiveAssigned ? (
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-zinc-400 block uppercase">
                          Tono actual
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-xl font-black text-amber-400 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                            {currentActiveTone}
                          </span>
                          {offsetSemitonos !== 0 ? (
                            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                              {offsetSemitonos > 0 ? `+${offsetSemitonos}` : offsetSemitonos} st
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              = Original
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-zinc-500 px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/5">
                        Sin tono asignado
                      </span>
                    )}
                  </div>
                </div>

                {/* Acciones Rápidas */}
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleSetToneForActiveMember(originalKey || 'C')}
                    className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-300 border border-white/10 flex items-center gap-1.5 transition-colors active:scale-95"
                  >
                    <Sparkles size={13} className="text-amber-400" />
                    <span>Usar Tono Original ({originalKey || 'C'})</span>
                  </button>

                  {isCurrentActiveAssigned && (
                    <button
                      type="button"
                      onClick={handleRemoveToneForActiveMember}
                      className="px-3 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-xs font-bold text-red-400 border border-red-500/20 transition-colors active:scale-95"
                    >
                      Quitar asignación
                    </button>
                  )}
                </div>

                {/* Selector Visual de Tonalidad (Coherente con Selector de Acordes de Studio) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Selecciona la Tonalidad
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Sostenidos (#) y Bemoles (b)
                    </span>
                  </div>

                  {/* 1. Tonalidades Naturales */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Notas Naturales
                    </span>
                    <div className="grid grid-cols-7 gap-1.5">
                      {NATURAL_KEYS.map((key) => {
                        const isSelected = currentActiveTone === key;
                        const isOriginal = originalKey === key;
                        const offset = calcularOffsetSemitonos(originalKey, key);

                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSetToneForActiveMember(key)}
                            className={`py-3 rounded-2xl flex flex-col items-center justify-center gap-0.5 border transition-all active:scale-95 relative ${
                              isSelected
                                ? 'bg-amber-500 text-zinc-950 font-black border-amber-400 shadow-md shadow-amber-500/20 scale-105 z-10'
                                : 'bg-zinc-900/90 hover:bg-zinc-800 text-white font-bold border-white/5 hover:border-white/15'
                            }`}
                          >
                            <span className="text-sm font-black">{key}</span>
                            <span
                              className={`text-[9px] font-bold ${
                                isSelected
                                  ? 'text-zinc-950/80'
                                  : isOriginal
                                    ? 'text-amber-400'
                                    : 'text-zinc-500'
                              }`}
                            >
                              {isOriginal ? 'Orig' : offset > 0 ? `+${offset}` : offset}
                            </span>
                            {isOriginal && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-1.5 right-1.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Tonalidades con Sostenidos y Bemoles */}
                  <div className="space-y-1.5 pt-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Sostenidos y Bemoles Admitidos
                    </span>
                    <div className="grid grid-cols-5 sm:grid-cols-5 gap-1.5">
                      {ACCIDENTAL_KEYS.map((key) => {
                        const isSelected = currentActiveTone === key;
                        const isOriginal = originalKey === key;
                        const offset = calcularOffsetSemitonos(originalKey, key);

                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSetToneForActiveMember(key)}
                            className={`py-2.5 rounded-xl flex flex-col items-center justify-center gap-0.5 border transition-all active:scale-95 relative ${
                              isSelected
                                ? 'bg-amber-500 text-zinc-950 font-black border-amber-400 shadow-md shadow-amber-500/20 scale-105 z-10'
                                : 'bg-zinc-900/70 hover:bg-zinc-800 text-zinc-300 font-bold border-white/5 hover:border-white/15'
                            }`}
                          >
                            <span className="text-xs font-black">{key}</span>
                            <span
                              className={`text-[9px] font-bold ${
                                isSelected
                                  ? 'text-zinc-950/80'
                                  : isOriginal
                                    ? 'text-amber-400'
                                    : 'text-zinc-500'
                              }`}
                            >
                              {isOriginal ? 'Orig' : offset > 0 ? `+${offset}` : offset}
                            </span>
                            {isOriginal && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-1.5 right-1.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Resumen de Cantantes Asignados */}
                <div className="pt-3 border-t border-white/5 space-y-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                    Resumen del Equipo ({Object.keys(draftTones).length} asignados)
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1">
                    {Object.keys(draftTones).length === 0 ? (
                      <p className="text-xs text-zinc-500 italic">
                        Ningún cantante tiene tono individual asignado. Todos usarán el tono original ({originalKey || 'C'}).
                      </p>
                    ) : (
                      Object.entries(draftTones).map(([name, tone]) => (
                        <div
                          key={name}
                          onClick={() => setSelectedMemberName(name)}
                          className={`px-2.5 py-1 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                            selectedMemberName?.toLowerCase() === name.toLowerCase()
                              ? 'bg-amber-500/20 border-amber-500 text-white'
                              : 'bg-zinc-900 border-white/10 text-zinc-300 hover:border-white/20'
                          }`}
                        >
                          <span className="truncate max-w-[120px]">{name}</span>
                          <span className="px-1.5 py-0.2 rounded bg-amber-500 text-zinc-950 font-black text-[10px]">
                            {tone}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3 text-zinc-500">
                <Music size={32} className="text-zinc-600" />
                <p className="text-xs font-bold text-zinc-400">
                  Selecciona una persona de la lista de la izquierda para configurar su tonalidad.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* PIE DE ACCIONES (Footer)                                   */}
        {/* ========================================================= */}
        <div className="p-4 border-t border-white/10 bg-zinc-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-zinc-400">
            {pendingChangesCount > 0 ? (
              <span className="flex items-center gap-1.5 text-amber-400 font-bold">
                <AlertCircle size={14} />
                <span>Tienes {pendingChangesCount} cambio(s) pendiente(s) por aplicar.</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-zinc-500">
                <CheckCircle2 size={14} className="text-emerald-500" />
                <span>Asignaciones al día.</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-300 border border-white/10 transition-colors active:scale-95"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-zinc-950 uppercase tracking-wider transition-all shadow-md shadow-amber-500/20 active:scale-95 flex items-center gap-1.5"
            >
              <Check size={15} />
              <span>Aplicar Asignaciones</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SingerToneModal;
