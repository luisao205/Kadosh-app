import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, onSnapshot, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { ArrowLeft, ChevronRight, Eye, EyeOff, Guitar, Link2, Link2Off, Mic2, Minus, Music2, Plus, Send, Settings2, Type, X } from 'lucide-react';
import { transponerNota, traducirAcorde } from '../../utils/musicCore';
import { parsearCancion } from '../../utils/songParser';
import { getEventSingerForSong, getSingerTone } from '../../utils/songAssignments';
import { resolveEffectiveLiveState } from '../../utils/liveState';
import useFitReturnContent from '../../hooks/useFitReturnContent';
import InternalScreenMedia from './InternalScreenMedia';
import InternalScreenBible from './InternalScreenBible';
import InternalScreenBlackout from './InternalScreenBlackout';
import InternalScreenPreaching from './InternalScreenPreaching';
import QuickMessagePresentation from './QuickMessagePresentation';
import InternalScreenCanva from './InternalScreenCanva';

const getSongIdsFromEvent = (evento) => {
  const setlistItems = evento?.setlist || (evento?.canciones || []).map(id => ({ type: 'song', value: id, idLocal: id }));
  return setlistItems.filter(item => item.type === 'song').map(item => item.value);
};

const readLocalSetting = (key, fallback) => {
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = window.localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
};

const writeLocalSetting = (key, value) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // La preferencia local no es critica para el retorno.
  }
};

const StageDisplayMusicos = ({
  eventoIdOverride,
  defaultViewMode = 'musico',
  storageScope = 'stageDisplay',
  user,
  initialEvento = null,
  initialSong = null
}) => {
  const { eventoId: routeEventoId } = useParams();
  const eventoId = eventoIdOverride || routeEventoId;
  const navigate = useNavigate();

  const [evento, setEvento] = useState(() => initialEvento);
  const [liveState, setLiveState] = useState(() => initialEvento?.liveState || null);
  const [songId, setSongId] = useState(() => initialSong?.id || initialEvento?.proyectorSongId || null);
  const [songData, setSongData] = useState(() => initialSong || null);
  const [eventSongs, setEventSongs] = useState(() => (initialSong ? [initialSong] : []));
  const [slide, setSlide] = useState(() => initialEvento?.proyectorSlide || null);
  const [nextSlide, setNextSlide] = useState(() => initialEvento?.proyectorNextSlide || null);
  const [media, setMedia] = useState(null);
  const [alerta, setAlerta] = useState(null);
  const [nextSong, setNextSong] = useState(null);
  const [showLogo, setShowLogo] = useState(false);
  const [offset, setOffset] = useState(0);
  const [formato, setFormato] = useState('american');
  const [notacion, setNotacion] = useState('sharps');
  const [hora, setHora] = useState(new Date());
  const [previewOpacity, setPreviewOpacity] = useState(0.8);
  const [showConfig, setShowConfig] = useState(false);
  const [secciones, setSecciones] = useState(() => (initialSong?.letraRaw ? parsearCancion(initialSong.letraRaw) : []));
  const [manualMode, setManualMode] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(() => initialEvento?.proyectorSlideIndex ?? -1);
  const [showDirectorPanel, setShowDirectorPanel] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [stageTarget, setStageTarget] = useState('all');
  const [stagePriority, setStagePriority] = useState('normal');
  const touchStartYRef = useRef(0);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 1024 : window.innerWidth,
    height: typeof window === 'undefined' ? 768 : window.innerHeight
  }));
  const musicAreaRef = useRef(null);
  const musicContentRef = useRef(null);

  const [viewMode, setViewMode] = useState(() => readLocalSetting(`${storageScope}.viewMode`, defaultViewMode));
  const [showChords, setShowChords] = useState(() => readLocalSetting(`${storageScope}.showChords`, defaultViewMode !== 'cantante'));
  const [fontScale, setFontScale] = useState(() => readLocalSetting(`${storageScope}.fontScale`, defaultViewMode === 'cantante' ? 1.08 : 1));

  const isSingerMode = viewMode === 'cantante';
  const shouldShowChords = showChords && !isSingerMode;
  const eventSongIds = useMemo(() => getSongIdsFromEvent(evento), [evento?.setlist, evento?.canciones]);
  const eventSongIdsKey = eventSongIds.join('|');

  useEffect(() => {
    if (defaultViewMode === 'musico' && storageScope === 'stageDisplay') {
      setViewMode('musico');
      setShowChords(true);
    }
  }, [defaultViewMode, storageScope]);

  useEffect(() => writeLocalSetting(`${storageScope}.viewMode`, viewMode), [storageScope, viewMode]);
  useEffect(() => writeLocalSetting(`${storageScope}.showChords`, showChords), [storageScope, showChords]);
  useEffect(() => writeLocalSetting(`${storageScope}.fontScale`, fontScale), [storageScope, fontScale]);

  useEffect(() => {
    const timer = setInterval(() => setHora(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!songId) {
      setSongData(null);
      setSecciones([]);
      return;
    }

    const fetchFullSong = async () => {
      try {
        const cachedSong = eventSongs.find(song => song.id === songId);
        if (cachedSong) {
          setSongData(cachedSong);
          setSecciones(parsearCancion(cachedSong.letraRaw || ''));
          return;
        }

        const songSnap = await getDoc(doc(db, 'canciones', songId));
        if (songSnap.exists()) {
          const data = { id: songSnap.id, ...songSnap.data() };
          setSongData(data);
          setSecciones(parsearCancion(data.letraRaw || ''));
        }
      } catch (err) {
        console.warn('Error al sincronizar canción en retorno:', err);
      }
    };

    fetchFullSong();
  }, [songId, eventSongs]);

  useEffect(() => {
    setOffset(0);
  }, [songId]);

  useEffect(() => {
    if (!manualMode && currentIndex !== -1) {
      const element = document.getElementById(`section-${currentIndex}`);
      if (element) element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [currentIndex, manualMode]);

  useEffect(() => {
    if (!eventoId) return undefined;

    const unsub = onSnapshot(doc(db, 'eventos', eventoId), (snap) => {
      if (!snap.exists()) return;

      const data = snap.data();
      const nextLiveState = resolveEffectiveLiveState(data);
      const nextSongId = nextLiveState.activeSongId;

      setEvento(data);
      setLiveState(nextLiveState);
      setSlide(data.proyectorSlide || null);
      if (!manualMode) setSongId(nextSongId);
      if (!songId && nextSongId) setSongId(nextSongId);
      setCurrentIndex(nextLiveState.activeSectionIndex);
      const routedMediaEnabled = Boolean(data.mediaOutputs && typeof data.mediaOutputs === 'object');
      const routedMedia = data.mediaOutputs?.musicians;
      const isProjectedMedia = !data.proyectorApagado && (
        data.projectorState?.type === 'media'
        || ['media', 'preaching-media'].includes(nextLiveState.activeContentType)
      );
      setMedia(routedMediaEnabled ? (routedMedia?.active ? routedMedia : null) : (isProjectedMedia ? (data.proyectorMedia || null) : null));
      setNextSlide(data.proyectorNextSlide || null);
      setAlerta(data.proyectorAlerta || null);
      setNextSong(data.proyectorNextSong || null);
      setShowLogo(data.proyectorLogo || false);
      setOffset(data.proyectorOffset || 0);
      if (data.preferencias?.formatoAcordes) setFormato(data.preferencias.formatoAcordes);
      if (data.preferencias?.notacion) setNotacion(data.preferencias.notacion);
    });

    return () => unsub();
  }, [eventoId, manualMode, songId]);

  useEffect(() => {
    let cancelled = false;
    if (!eventSongIds.length) {
      setEventSongs([]);
      return undefined;
    }

    const fetchEventSongs = async () => {
      try {
        const uniqueIds = [...new Set(eventSongIds)];
        const snaps = await Promise.all(uniqueIds.map(id => getDoc(doc(db, 'canciones', id))));
        if (cancelled) return;
        setEventSongs(snaps.filter(snap => snap.exists()).map(snap => ({ id: snap.id, ...snap.data() })));
      } catch (err) {
        console.warn('Error al sincronizar canciones del evento:', err);
      }
    };

    fetchEventSongs();
    return () => { cancelled = true; };
  }, [eventSongIdsKey]);

  const liveSongId = liveState?.activeSongId || null;
  const liveSongTitle = liveState?.activeSongTitle || eventSongs.find(song => song.id === liveSongId)?.titulo || 'Sin cancion activa';
  const displayedSongTitle = songData?.titulo || liveSongTitle;
  const displayedSongIsLive = songId && liveSongId && songId === liveSongId;
  const activeSectionTitle = liveState?.activeSectionTitle || (currentIndex >= 0 ? `Seccion ${currentIndex + 1}` : '--');
  const nextSectionTitle = nextSlide?.titulo || nextSong || '--';

  const toneInfo = useMemo(() => {
    if (!songData) return '';
    const originalTone = songData.tonoOriginal || songData.tono || '';
    let targetTone = originalTone;
    const singer = getEventSingerForSong(evento, songData.id);
    targetTone = getSingerTone(songData, singer) || targetTone;

    if (!targetTone) return '';
    return traducirAcorde(targetTone, formato, notacion);
  }, [songData, evento, formato, notacion]);

  const isMobileLandscape = viewport.width > viewport.height && viewport.height <= 500;
  const lyricSize = isMobileLandscape
    ? `clamp(${isSingerMode ? 1.05 : 1.08}rem, ${isSingerMode ? 4.8 : 4.7}vmin, ${isSingerMode ? 2.45 : 2.35}rem)`
    : `clamp(${isSingerMode ? 1.45 : 1.36}rem, ${isSingerMode ? 4.6 : 4.1}vmin, ${isSingerMode ? 4.3 : 3.85}rem)`;
  const chordSize = isMobileLandscape ? 'clamp(0.9rem, 2.7vmin, 1.35rem)' : 'clamp(0.95rem, 2.45vmin, 1.8rem)';
  const scaledLyricSize = `calc(${lyricSize} * ${fontScale} * var(--return-content-scale, 1))`;
  const scaledChordSize = `calc(${chordSize} * ${fontScale} * var(--return-content-scale, 1))`;
  const prepareText = nextSlide
    ? (nextSlide.texto.trim() === '' ? `${nextSlide.titulo || 'Instrumental'} (Toda la banda)` : nextSlide.texto.split('\n').map(line => line.trim()).filter(Boolean)[0] || nextSlide.titulo || '---')
    : nextSong || '---';
  // FASE 2: Renderizar siempre todas las secciones para permitir exploracion libre y scroll
  const displayedSections = useMemo(
    () => secciones.map((sec, idx) => ({ sec, idx })),
    [secciones]
  );

  // useFitReturnContent se deshabilita para el scroll de multiples secciones, preservando lectura optima
  useFitReturnContent({
    containerRef: musicAreaRef,
    contentRef: musicContentRef,
    enabled: false,
    minScale: isMobileLandscape ? 0.78 : 0.72,
    dependencies: [songId, currentIndex, fontScale, shouldShowChords, isSingerMode, offset, formato, notacion, isMobileLandscape]
  });

  // FASE 2: Anticipacion musical inteligente de la siguiente seccion (prioriza proyectorNextSlide autoritativo)
  const nextSectionChordsInfo = useMemo(() => {
    let targetSection = null;
    let nextTitle = nextSlide?.titulo || '';

    if (nextSlide) {
      if (nextSlide.sectionIndex !== null && nextSlide.sectionIndex !== undefined && secciones[nextSlide.sectionIndex]) {
        targetSection = secciones[nextSlide.sectionIndex];
        nextTitle = targetSection.titulo || nextSlide.titulo;
      } else if (nextSlide.sectionId) {
        targetSection = secciones.find(s => s.id === nextSlide.sectionId) || null;
      } else if (nextSlide.titulo) {
        targetSection = secciones.find(s => s.titulo && s.titulo.toLowerCase().trim() === nextSlide.titulo.toLowerCase().trim()) || null;
      }

      if (!targetSection && nextSlide.lineas) {
        try {
          const parsedLines = JSON.parse(nextSlide.lineas);
          if (Array.isArray(parsedLines)) {
            targetSection = { titulo: nextSlide.titulo, lineas: parsedLines };
          }
        } catch {
          // ignore malformed lineas
        }
      }
    }

    if (!targetSection && currentIndex >= 0 && currentIndex + 1 < secciones.length) {
      targetSection = secciones[currentIndex + 1];
      if (!nextTitle) nextTitle = targetSection.titulo;
    }

    let isNextSong = false;
    if (!targetSection && nextSong) {
      const nextSongObj = eventSongs.find(s => (s.titulo && s.titulo.toLowerCase().trim() === nextSong.toLowerCase().trim()) || s.id === nextSong);
      if (nextSongObj?.letraRaw) {
        const nextSongSections = parsearCancion(nextSongObj.letraRaw);
        if (nextSongSections.length > 0) {
          targetSection = nextSongSections[0];
          nextTitle = `${nextSongObj.titulo} (1ª sec)`;
          isNextSong = true;
        }
      }
    }

    if (!targetSection) {
      return {
        title: nextTitle || nextSectionTitle,
        chords: [],
        firstChord: null,
        chordSequence: '',
        hasChords: false
      };
    }

    const rawChords = [];
    const lines = targetSection.items?.length
      ? targetSection.items.filter(item => item.type === 'lyrics').map(item => item.line)
      : targetSection.lineas || [];

    lines.forEach(line => {
      line.forEach(palabra => {
        palabra.forEach(silaba => {
          if (silaba.acorde && silaba.acorde.trim()) {
            rawChords.push(silaba.acorde.trim());
          }
        });
      });
    });

    if (rawChords.length === 0) {
      return {
        title: nextTitle || targetSection.titulo || '--',
        chords: [],
        firstChord: null,
        chordSequence: '',
        hasChords: false
      };
    }

    const dedupChords = [];
    rawChords.forEach(c => {
      if (dedupChords.length === 0 || dedupChords[dedupChords.length - 1] !== c) {
        dedupChords.push(c);
      }
    });

    const activeOffset = isNextSong ? 0 : offset;
    const formattedChords = dedupChords.map(c => traducirAcorde(transponerNota(c, activeOffset), formato, notacion));
    const firstChord = formattedChords[0] || null;
    const sequence = formattedChords.slice(0, 4).join(' · ');

    return {
      title: nextTitle || targetSection.titulo || '--',
      chords: formattedChords,
      firstChord,
      chordSequence: sequence,
      hasChords: true,
      capo: songData?.capo ? `Capo ${songData.capo}` : null
    };
  }, [nextSlide, currentIndex, secciones, nextSong, eventSongs, offset, formato, notacion, songData?.capo, nextSectionTitle]);

  // FASE 2: Deteccion de desplazamiento manual deliberado (gestos tactiles y rueda)
  const handleTouchStart = (e) => {
    if (e.touches && e.touches[0]) {
      touchStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e) => {
    if (manualMode) return;
    if (e.touches && e.touches[0]) {
      const deltaY = Math.abs(e.touches[0].clientY - touchStartYRef.current);
      if (deltaY > 12) {
        setManualMode(true);
      }
    }
  };

  const handleWheel = (e) => {
    if (manualMode) return;
    if (Math.abs(e.deltaY) > 8) {
      setManualMode(true);
    }
  };

  const returnToLive = () => {
    setManualMode(false);
    if (liveSongId && liveSongId !== songId) {
      setSongId(liveSongId);
    }
    const liveIdx = liveState?.activeSectionIndex ?? -1;
    setCurrentIndex(liveIdx);
    if (liveIdx !== -1) {
      requestAnimationFrame(() => {
        const element = document.getElementById(`section-${liveIdx}`);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }
  };

  const selectManualSong = (id) => {
    setManualMode(true);
    setSongId(id);
  };

  const adjustFont = (delta) => {
    setFontScale(prev => Math.min(1.45, Math.max(0.78, Number((prev + delta).toFixed(2)))));
  };

  const alertaData = typeof alerta === 'string' ? { text: alerta, priority: 'urgente', target: 'all' } : alerta;
  const alertIsActive = alertaData && alertaData.active !== false && (!alertaData.expiresAt || alertaData.expiresAt > Date.now());
  const shouldShowAlert = alertIsActive && (!alertaData.target || alertaData.target === 'all' || alertaData.target === 'musicos');
  const alertPriority = alertaData?.priority || 'normal';

  // KADOSH_PROJECTION_CLOCK_V1
  const projectorStateForClock = evento?.projectorState || null;
  const showProjectionClock = Boolean(
    media?.url
    || projectorStateForClock?.type === 'media'
    || projectorStateForClock?.type === 'preaching'
    || projectorStateForClock?.type === 'quickMessage'
    || projectorStateForClock?.contentType === 'bible'
    || projectorStateForClock?.contentType === 'quickMessage'
  );

  const normalizedRole = (user?.rol || user?.role || '').toLowerCase();
  const ownerEmail = import.meta.env.VITE_OWNER_EMAIL || 'luistorresdrums2024@gmail.com';
  const canSendStageMessages = ['dueño', 'dueno', 'admin', 'multimedia', 'director', 'lider', 'líder'].includes(normalizedRole) || user?.email === ownerEmail;
  const quickStageMessages = ['Repite coro', 'Solo voces', 'Entramos todos', 'Final', 'Sube tono', 'Baja dinámica', 'Más suave', 'Corte', 'Espera', 'Sigue', 'Puente', 'Ministración'];

  const sendStageMessage = async (messageOverride = null) => {
    if (!canSendStageMessages) return;
    const text = typeof messageOverride === 'string' ? messageOverride.trim() : stageMsg.trim();
    if (!text) return;
    const durations = { normal: 7000, importante: 10000, urgente: 16000 };
    const now = Date.now();
    await setDoc(doc(db, 'eventos', eventoId), {
      proyectorAlerta: {
        text,
        priority: stagePriority,
        target: stageTarget,
        sentAt: now,
        expiresAt: now + (durations[stagePriority] || durations.normal),
        active: true,
        sentBy: user?.nombre || user?.email || 'Retorno'
      }
    }, { merge: true });
    if (!messageOverride) setStageMsg('');
  };

  const clearStageMessage = async () => {
    if (!canSendStageMessages) return;
    await setDoc(doc(db, 'eventos', eventoId), { proyectorAlerta: null }, { merge: true });
  };

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-screen max-w-full bg-zinc-950 text-white flex flex-col font-sans overflow-hidden selection:bg-transparent"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:88px_88px] pointer-events-none" />

      {manualMode && (
        <div className="relative z-[60] shrink-0 border-b border-amber-300/30 bg-amber-500 text-zinc-950 px-3 py-1.5 sm:py-2 sm:px-5">
          <div className="mx-auto flex w-full max-w-7xl flex-row items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Link2Off size={18} className="shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-black uppercase tracking-wide leading-none">Modo manual</p>
                <p className="truncate text-xs sm:text-sm font-bold mt-0.5">
                  {displayedSongIsLive ? `En vivo: ${activeSectionTitle}` : `En vivo: ${liveSongTitle} · ${activeSectionTitle}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={returnToLive}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 sm:gap-2 rounded-xl bg-zinc-950 px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-black uppercase text-white active:scale-95 shadow-md hover:bg-zinc-900 transition-colors cursor-pointer"
              title="Volver a la canción y sección activa en vivo"
            >
              <Link2 size={15} /> Volver al vivo
            </button>
          </div>
        </div>
      )}

      {showProjectionClock && (
        <div
          className="pointer-events-none fixed z-[85] rounded-2xl border border-white/10 bg-black/55 px-3 py-2 shadow-2xl backdrop-blur-md"
          style={{
            top: 'max(0.75rem, env(safe-area-inset-top))',
            right: 'max(0.75rem, env(safe-area-inset-right))'
          }}
          aria-label="Hora actual"
        >
          <div className="font-mono text-[clamp(1.1rem,1.8vw,2rem)] font-black tabular-nums tracking-tight text-white/95 drop-shadow-lg">
            {hora.toLocaleTimeString('es-ES', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: false
            })}
          </div>
        </div>
      )}

      {media?.url && <InternalScreenMedia media={media} label="Multimedia en retorno de musicos" opacity={previewOpacity} />}
      {/* KADOSH_TARGETED_BIBLE_POINT_MUSICIANS_V1 */}
      {evento?.projectionTargets?.musicians !== false && <QuickMessagePresentation eventData={evento} layerClassName="z-[75]" />}
      {evento?.projectionTargets?.musicians !== false && <InternalScreenBible eventData={evento} />}
      <InternalScreenPreaching eventData={evento} />
      <InternalScreenBlackout active={evento?.proyectorApagado === true} />
      <InternalScreenCanva state={evento?.canvaOutputs?.musicians} label="Canva en retorno de músicos" />

      <header className="relative z-10 shrink-0 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-sm">
        <div className={`mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-5 lg:px-8 ${isMobileLandscape ? 'gap-2 px-2 py-px' : 'py-2 lg:py-4'}`}>
          <div className={`flex min-w-0 items-center gap-2 lg:gap-4 ${isMobileLandscape ? 'gap-1.5' : ''}`}>
            <button onClick={() => navigate(`/setlist/${eventoId}`)} className={`shrink-0 rounded-full bg-zinc-800/70 text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-white ${isMobileLandscape ? 'p-1' : 'p-2'}`} title="Volver">
              <ArrowLeft className={isMobileLandscape ? 'h-4 w-4' : 'h-5 w-5'} />
            </button>
            <div className="min-w-0">
              <div className={`${manualMode ? 'text-amber-400' : 'text-emerald-400'} flex items-center gap-2 font-black uppercase ${isMobileLandscape ? 'gap-1 text-[7px] leading-none tracking-[0.1em]' : 'text-[10px] tracking-[0.18em]'}`}>
                <span className={`${isMobileLandscape ? 'h-1.5 w-1.5' : 'h-2 w-2'} rounded-full ${manualMode ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'}`} />
                {manualMode ? 'Modo manual' : 'Siguiendo en vivo'}
              </div>
              <h1 className={`truncate font-black uppercase tracking-wide text-zinc-100 ${isMobileLandscape ? 'text-[15px] leading-tight' : 'text-lg sm:text-2xl lg:text-4xl'}`}>
                {displayedSongTitle}
              </h1>
            </div>
          </div>

          <div className={`${isMobileLandscape ? 'block' : 'hidden sm:block'} shrink-0 text-right`}>
            <div className={`font-mono font-black tabular-nums text-white ${isMobileLandscape ? 'text-base leading-none' : 'text-2xl lg:text-4xl'}`}>
              {hora.toLocaleTimeString('es-ES', { hour12: false })}
            </div>
            <p className={`font-bold uppercase tracking-widest text-zinc-500 ${isMobileLandscape ? 'text-[7px]' : 'text-[10px]'}`}>{isSingerMode ? 'Cantante' : 'Musico'}</p>
          </div>
        </div>

        <div className={`mx-auto grid w-full max-w-7xl grid-cols-4 gap-1.5 sm:gap-2 px-2.5 sm:px-5 lg:px-8 ${isMobileLandscape ? 'gap-1 px-2 pb-px' : 'pb-2 lg:pb-4'}`}>
          <div className={`min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 px-2 sm:px-3 ${isMobileLandscape ? 'rounded-lg px-1.5 py-px' : 'py-1.5 sm:py-2'}`}>
            <p className={`${isMobileLandscape ? 'text-[7px] leading-none tracking-[0.08em]' : 'text-[8px] sm:text-[9px] tracking-wider sm:tracking-widest'} font-black uppercase text-zinc-500 truncate`}>Tono</p>
            <p className={`truncate font-black text-yellow-300 ${isMobileLandscape ? 'mt-0.5 text-xs leading-none' : 'text-sm sm:text-base lg:text-2xl'}`}>{toneInfo || '--'}</p>
          </div>
          <div className={`min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 px-2 sm:px-3 ${isMobileLandscape ? 'rounded-lg px-1.5 py-px' : 'py-1.5 sm:py-2'}`}>
            <p className={`${isMobileLandscape ? 'text-[7px] leading-none tracking-[0.08em]' : 'text-[8px] sm:text-[9px] tracking-wider sm:tracking-widest'} font-black uppercase text-zinc-500 truncate`}>Actual</p>
            <p className={`truncate font-black text-blue-300 ${isMobileLandscape ? 'mt-0.5 text-xs leading-none' : 'text-xs sm:text-sm lg:text-xl'}`}>{activeSectionTitle}</p>
          </div>
          <div className={`min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 px-2 sm:px-3 ${isMobileLandscape ? 'rounded-lg px-1.5 py-px' : 'py-1.5 sm:py-2'}`}>
            {/* Header: en escritorio muestra badge a la derecha; en móvil portrait sólo el label para evitar invasión */}
            <div className="flex items-center justify-between gap-1 min-w-0">
              <p className={`${isMobileLandscape ? 'text-[7px] leading-none tracking-[0.08em]' : 'text-[8px] sm:text-[9px] tracking-wider sm:tracking-widest'} font-black uppercase text-zinc-500 truncate`}>
                Siguiente
              </p>
              {shouldShowChords && nextSectionChordsInfo.hasChords && nextSectionChordsInfo.firstChord && (
                <span className={`hidden sm:inline-block font-mono font-black text-yellow-300 bg-yellow-500/10 border border-yellow-500/20 px-1.5 rounded shrink-0 ${isMobileLandscape ? 'text-[8px]' : 'text-[10px]'}`}>
                  ▶ {nextSectionChordsInfo.firstChord}
                </span>
              )}
            </div>

            {/* Título de la sección siguiente */}
            <p className={`truncate font-black text-emerald-300 ${isMobileLandscape ? 'mt-0.5 text-xs leading-none' : 'text-xs sm:text-sm lg:text-xl leading-tight'}`}>
              {nextSectionChordsInfo.title}
            </p>

            {/* En móvil portrait: reorganización vertical mostrando badge inicial y progresión adaptada */}
            {shouldShowChords && nextSectionChordsInfo.hasChords && (
              <div className="sm:hidden flex items-center gap-1 min-w-0 mt-0.5">
                {nextSectionChordsInfo.firstChord && (
                  <span className="font-mono text-[8.5px] font-black text-yellow-300 bg-yellow-500/10 border border-yellow-500/20 px-1 py-0.5 rounded shrink-0 leading-none">
                    ▶ {nextSectionChordsInfo.firstChord}
                  </span>
                )}
                {nextSectionChordsInfo.chordSequence && (
                  <span className="truncate font-mono text-[8px] font-bold text-yellow-300/80 leading-none">
                    ({nextSectionChordsInfo.chordSequence})
                  </span>
                )}
              </div>
            )}

            {/* En escritorio (>= sm): progresión completa debajo del título */}
            {shouldShowChords && nextSectionChordsInfo.hasChords && nextSectionChordsInfo.chordSequence && (
              <p className={`hidden sm:block truncate font-mono font-bold text-yellow-300/80 ${isMobileLandscape ? 'text-[7px] leading-tight' : 'text-[11px] sm:text-xs mt-0.5'}`}>
                ({nextSectionChordsInfo.chordSequence})
              </p>
            )}
          </div>
          <div className={`min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 px-2 sm:px-3 ${isMobileLandscape ? 'rounded-lg px-1.5 py-px' : 'py-1.5 sm:py-2'}`}>
            <p className={`${isMobileLandscape ? 'text-[7px] leading-none tracking-[0.08em]' : 'text-[8px] sm:text-[9px] tracking-wider sm:tracking-widest'} font-black uppercase text-zinc-500 truncate`}>
              Actualizado por
            </p>
            <p className={`truncate font-black text-zinc-300 ${isMobileLandscape ? 'mt-0.5 text-xs leading-none' : 'text-xs sm:text-sm'}`}>
              {liveState?.updatedBy || 'Multimedia'}
            </p>
          </div>
        </div>

        {!isMobileLandscape && eventSongs.length > 0 && (
          <div className={`mx-auto flex w-full max-w-7xl gap-2 overflow-x-auto px-3 sm:px-5 lg:px-8 [&::-webkit-scrollbar]:hidden ${isMobileLandscape ? 'pb-1' : 'pb-2'}`}>
            {eventSongs.map((song, idx) => {
              const isDisplayed = song.id === songId;
              const isLive = song.id === liveSongId;
              return (
                <button
                  key={song.id}
                  onClick={() => selectManualSong(song.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 font-black transition-colors ${isMobileLandscape ? 'max-w-[10rem] py-1 text-[9px]' : 'max-w-[14rem] py-1.5 text-[10px]'} ${isLive ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' : isDisplayed ? 'border-blue-500/50 bg-blue-500/15 text-blue-200' : 'border-zinc-800 bg-zinc-900 text-zinc-400'}`}
                  title={song.titulo}
                >
                  <Music2 size={13} className="shrink-0" />
                  <span className="truncate">{idx + 1}. {song.titulo}</span>
                  {isLive && <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[8px] uppercase text-zinc-950">Vivo</span>}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {shouldShowAlert && alertPriority === 'urgente' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[radial-gradient(circle_at_50%_35%,rgba(248,113,113,0.92),rgba(185,28,28,0.82)_45%,rgba(69,10,10,0.72)_100%)] p-8 text-center backdrop-blur-[2px]">
          <div className="absolute inset-0 bg-black/15" />
          <div className="relative rounded-[2rem] border border-white/20 bg-black/20 px-8 py-7 shadow-2xl">
            <h2 className="mb-4 text-4xl font-black uppercase italic text-white md:text-6xl">Urgente / Atención musicos</h2>
            <p className="text-5xl font-black text-white drop-shadow-2xl md:text-8xl">{alertaData.text}</p>
          </div>
        </div>
      )}

      {shouldShowAlert && alertPriority !== 'urgente' && (
        <div className={`fixed left-3 right-3 z-[90] mx-auto max-w-5xl rounded-3xl border px-5 py-4 text-center shadow-2xl backdrop-blur-md ${alertPriority === 'importante' ? 'top-24 border-amber-300/50 bg-amber-500/90 text-zinc-950' : 'bottom-24 border-white/10 bg-zinc-950/88 text-white'}`}>
          <p className={`text-[10px] font-black uppercase tracking-[0.24em] ${alertPriority === 'importante' ? 'text-zinc-900/70' : 'text-emerald-300'}`}>
            {alertPriority === 'importante' ? 'Atención musicos' : 'Mensaje a musicos'}
          </p>
          <p className="mt-1 text-2xl font-black leading-tight sm:text-4xl">{alertaData.text}</p>
        </div>
      )}

      <main
        ref={musicAreaRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onWheel={handleWheel}
        className={`relative z-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden scroll-pb-6 px-2 sm:px-5 lg:px-8 [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [-ms-overflow-style:none] ${isMobileLandscape ? 'py-0.5' : 'pb-6 pt-3 lg:pb-8 lg:pt-7'}`}
      >
        {showLogo ? (
          <div className="flex h-full items-center justify-center text-center">
            <span className="text-2xl font-black italic text-zinc-700 sm:text-5xl">Logo Kadosh en pantalla</span>
          </div>
        ) : secciones.length > 0 ? (
          <div ref={musicContentRef} className={`mx-auto flex w-full max-w-7xl flex-col ${isMobileLandscape ? 'gap-2 pb-2' : 'gap-5 pb-8 sm:gap-7 sm:pb-12'}`}>
            {displayedSections.map(({ sec, idx }) => {
              const isActive = currentIndex === idx && displayedSongIsLive;
              return (
                <section
                  key={`${sec.titulo}-${idx}`}
                  id={`section-${idx}`}
                  className={`rounded-2xl border px-3 transition-all duration-300 sm:px-6 lg:px-9 ${isMobileLandscape ? 'py-2' : 'py-3 sm:py-5 lg:py-6'} ${isActive ? 'border-blue-400 bg-blue-500/12 shadow-[0_0_45px_rgba(59,130,246,0.2)]' : 'border-white/5 bg-zinc-900/40 opacity-85'}`}
                >
                  <div className={`flex items-center justify-between gap-3 ${isMobileLandscape ? 'mb-2' : 'mb-3 sm:mb-4'}`}>
                    <span className={`inline-flex rounded-lg px-3 py-1 font-black uppercase tracking-widest ${isMobileLandscape ? 'text-[9px]' : 'text-[10px] sm:text-xs'} ${isActive ? 'bg-blue-500 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                      {sec.titulo}
                    </span>
                    {isActive && <span className="hidden text-[10px] font-black uppercase tracking-widest text-blue-200 sm:inline">En vivo</span>}
                  </div>

                  <div className={`flex flex-col ${isMobileLandscape ? 'gap-2' : isSingerMode ? 'gap-3 sm:gap-4' : 'gap-4 sm:gap-6'}`}>
                    {(sec.items?.length ? sec.items : sec.lineas.map(line => ({ type: 'lyrics', line }))).map((item, idxL) => item.type === 'cue' ? (
                      <div key={idxL} className={`mx-auto inline-flex max-w-full items-center justify-center rounded-2xl border text-center font-black uppercase tracking-wide ${isMobileLandscape ? 'px-3 py-1' : 'px-4 py-2'} ${isSingerMode ? 'border-violet-300/50 bg-violet-500/25 text-violet-100' : 'border-violet-400/30 bg-violet-500/15 text-violet-200'}`} style={{ fontSize: `calc(${isSingerMode ? 'clamp(1rem, 3.4vmin, 2.1rem)' : 'clamp(0.82rem, 2.4vmin, 1.35rem)'} * ${fontScale} * var(--return-content-scale, 1))` }}>
                        * {item.text}
                      </div>
                    ) : item.type === 'blank' ? (
                      <div key={idxL} className={isMobileLandscape ? 'h-2 w-full' : 'h-5 w-full'} />
                    ) : (
                      <div key={idxL} className="flex min-h-[1.8rem] w-full flex-wrap justify-center gap-x-2 gap-y-2 text-center sm:gap-x-3 lg:gap-x-4">
                        {item.line.map((palabra, idxP) => (
                          <div key={idxP} className="flex items-end whitespace-nowrap">
                            {palabra.map((silaba, idxS) => (
                              <span key={idxS} className="inline-flex flex-col items-start justify-end">
                                {shouldShowChords && (
                                  <span
                                    className={`${isMobileLandscape ? 'mb-0.5' : 'mb-1'} flex min-h-[1.05em] items-end font-black leading-none ${isActive ? 'text-yellow-300' : 'text-zinc-500'}`}
                                    style={{ fontSize: scaledChordSize }}
                                  >
                                    {silaba.acorde ? traducirAcorde(transponerNota(silaba.acorde, offset), formato, notacion) : ''}
                                  </span>
                                )}
                                <span
                                  className={`font-black leading-[1.08] tracking-normal drop-shadow-lg ${isActive ? 'text-white' : 'text-zinc-300'}`}
                                  style={{ fontSize: scaledLyricSize }}
                                >
                                  {silaba.texto}
                                </span>
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : slide ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="text-3xl font-black italic text-zinc-600 sm:text-6xl">{slide.titulo ? slide.titulo.toUpperCase() : 'INSTRUMENTAL'}</span>
            <span className="mt-4 text-xs font-black uppercase tracking-widest text-emerald-400">Toda la banda</span>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-center">
            <span className="text-3xl font-black text-zinc-800 sm:text-6xl">KADOSH APP</span>
          </div>
        )}
      </main>


      <footer className={`relative z-10 shrink-0 border-t border-zinc-800 bg-zinc-950/95 px-2 shadow-[0_-10px_30px_rgba(0,0,0,0.45)] sm:px-5 lg:px-8 ${isMobileLandscape ? 'py-px' : 'py-2'}`}>
        <div className={`mx-auto flex w-full max-w-7xl gap-2 md:flex-row md:items-center md:justify-between ${isMobileLandscape ? 'gap-1.5 flex-row items-center' : 'flex-col'}`}>
          <div className={`flex min-w-0 items-center rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 md:flex-1 ${isMobileLandscape ? 'gap-1.5 rounded-lg px-2 py-px' : 'gap-3 py-2'}`}>
            <div className={`flex shrink-0 items-center justify-center rounded-full border border-zinc-700 bg-zinc-800 ${isMobileLandscape ? 'h-5 w-5' : 'h-9 w-9'}`}>
              <ChevronRight className={`${isMobileLandscape ? 'h-3 w-3' : 'h-5 w-5'} text-emerald-300`} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className={`${isMobileLandscape ? 'text-[7px] leading-none tracking-[0.08em]' : 'text-[9px] tracking-widest'} font-black uppercase text-zinc-500`}>Preparar</p>
                {shouldShowChords && nextSectionChordsInfo.hasChords && nextSectionChordsInfo.firstChord && (
                  <span className="text-[10px] sm:text-xs font-mono font-black text-yellow-300 bg-yellow-400/10 border border-yellow-400/20 px-2 py-0.5 rounded-md">
                    Entra en: <span className="text-white font-black">{nextSectionChordsInfo.firstChord}</span> {nextSectionChordsInfo.chordSequence ? `[${nextSectionChordsInfo.chordSequence}]` : ''}
                  </span>
                )}
              </div>
              <p className={`truncate font-black text-zinc-200 ${isMobileLandscape ? 'mt-0.5 text-xs leading-none' : 'text-sm sm:text-xl'}`}>{prepareText}</p>
            </div>
          </div>

          <div className={`flex items-center gap-2 overflow-x-auto pb-0.5 md:justify-end [&::-webkit-scrollbar]:hidden ${isMobileLandscape ? 'shrink-0 gap-1 pb-0' : ''}`}>
            <button onClick={() => setViewMode(isSingerMode ? 'musico' : 'cantante')} className={`inline-flex shrink-0 items-center gap-2 rounded-xl border font-black uppercase ${isMobileLandscape ? 'rounded-lg px-1.5 py-1 text-[0px]' : 'px-3 py-2 text-[11px]'} ${isSingerMode ? 'border-pink-400/40 bg-pink-500/15 text-pink-200' : 'border-blue-400/40 bg-blue-500/15 text-blue-200'}`}>
              {isSingerMode ? <Mic2 size={isMobileLandscape ? 14 : 16} /> : <Guitar size={isMobileLandscape ? 14 : 16} />}
              <span className={isMobileLandscape ? 'sr-only' : ''}>{isSingerMode ? 'Cantante' : 'Musico'}</span>
            </button>
            <button onClick={() => setShowChords(prev => !prev)} className={`inline-flex shrink-0 items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 font-black uppercase text-zinc-300 ${isMobileLandscape ? 'rounded-lg px-1.5 py-1 text-[0px]' : 'px-3 py-2 text-[11px]'}`}>
              {shouldShowChords ? <EyeOff size={isMobileLandscape ? 14 : 16} /> : <Eye size={isMobileLandscape ? 14 : 16} />}
              <span className={isMobileLandscape ? 'sr-only' : ''}>{shouldShowChords ? 'Ocultar acordes' : 'Ver acordes'}</span>
            </button>
            <button onClick={() => adjustFont(-0.08)} className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 ${isMobileLandscape ? 'h-6 w-6 rounded-lg' : 'h-10 w-10'}`} title="Reducir letra">
              <Minus size={isMobileLandscape ? 14 : 17} />
            </button>
            <button onClick={() => adjustFont(0.08)} className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 ${isMobileLandscape ? 'h-6 w-6 rounded-lg' : 'h-10 w-10'}`} title="Aumentar letra">
              <Plus size={isMobileLandscape ? 14 : 17} />
            </button>
            <button onClick={() => setShowConfig(!showConfig)} className={`inline-flex shrink-0 items-center justify-center rounded-xl border ${isMobileLandscape ? 'h-6 w-6 rounded-lg' : 'h-10 w-10'} ${showConfig ? 'border-violet-400 bg-violet-600 text-white' : 'border-zinc-700 bg-zinc-900 text-zinc-300'}`} title="Ajustes">
              <Settings2 size={isMobileLandscape ? 14 : 17} />
            </button>
            {manualMode && (
              <button onClick={returnToLive} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-[11px] font-black uppercase text-zinc-950">
                <Link2 size={16} /> Vivo
              </button>
            )}
          </div>
        </div>
      </footer>

      {canSendStageMessages && (
        <div className="fixed left-3 bottom-24 z-50 sm:left-5">
          {!showDirectorPanel ? (
            <button
              onClick={() => setShowDirectorPanel(true)}
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/25 bg-zinc-950/80 text-emerald-200 shadow-2xl backdrop-blur-md"
              title="Indicaciones"
            >
              <Send size={17} />
            </button>
          ) : (
            <div className="w-[min(92vw,340px)] rounded-3xl border border-white/10 bg-zinc-900/96 p-4 shadow-2xl backdrop-blur-md">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs font-black uppercase tracking-widest text-emerald-300">Indicaciones</p>
                <button onClick={() => setShowDirectorPanel(false)} className="rounded-xl bg-zinc-800 p-2 text-zinc-300"><X size={15}/></button>
              </div>

              <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-zinc-950 p-1">
                {[
                  ['musicos', 'Musicos'],
                  ['cantantes', 'Cantantes'],
                  ['all', 'Todos']
                ].map(([target, label]) => (
                  <button key={target} onClick={() => setStageTarget(target)} className={`rounded-xl px-2 py-2 text-[9px] font-black uppercase ${stageTarget === target ? 'bg-blue-600 text-white' : 'text-zinc-500'}`}>{label}</button>
                ))}
              </div>

              <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-zinc-950 p-1">
                {['normal', 'importante', 'urgente'].map(level => (
                  <button key={level} onClick={() => setStagePriority(level)} className={`rounded-xl px-2 py-2 text-[9px] font-black uppercase ${stagePriority === level ? (level === 'urgente' ? 'bg-red-600 text-white' : level === 'importante' ? 'bg-amber-500 text-zinc-950' : 'bg-emerald-600 text-white') : 'text-zinc-500'}`}>{level}</button>
                ))}
              </div>

              <div className="mb-3 grid grid-cols-2 gap-2">
                {quickStageMessages.map(msg => (
                  <button key={msg} onClick={() => sendStageMessage(msg)} className="rounded-xl bg-zinc-800 px-3 py-2 text-[10px] font-black uppercase text-zinc-200 active:scale-95">{msg}</button>
                ))}
              </div>

              <div className="flex gap-2">
                <input value={stageMsg} onChange={e => setStageMsg(e.target.value)} placeholder="Mensaje manual..." className="min-w-0 flex-1 rounded-2xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500" />
                <button onClick={() => sendStageMessage()} disabled={!stageMsg.trim()} className="rounded-2xl bg-emerald-600 px-3 text-white disabled:opacity-40"><Send size={16}/></button>
                <button onClick={clearStageMessage} className="rounded-2xl bg-zinc-800 px-3 text-zinc-300"><X size={16}/></button>
              </div>
            </div>
          )}
        </div>
      )}

      {showConfig && (
        <div className="fixed bottom-20 right-2 z-50 w-[min(92vw,360px)] rounded-2xl border border-white/10 bg-zinc-900/95 p-4 shadow-2xl backdrop-blur-md sm:right-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-xs font-black uppercase tracking-widest text-zinc-400">Ajustes locales</p>
            <button onClick={() => setShowConfig(false)} className="text-xs font-black uppercase text-zinc-500">Cerrar</button>
          </div>

          <div className="space-y-4">
            <div>
              <p className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-zinc-500"><Type size={14} /> Letra {Math.round(fontScale * 100)}%</p>
              <div className="flex items-center gap-2">
                <button onClick={() => adjustFont(-0.08)} className="h-10 w-10 rounded-xl bg-zinc-800 font-black">-</button>
                <input type="range" min="0.78" max="1.45" step="0.01" value={fontScale} onChange={(e) => setFontScale(Number(e.target.value))} className="flex-1 accent-emerald-500" />
                <button onClick={() => adjustFont(0.08)} className="h-10 w-10 rounded-xl bg-zinc-800 font-black">+</button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">Corregir tono local</p>
              <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-2">
                <button onClick={() => setOffset(prev => prev - 1)} className="h-10 w-10 rounded-lg bg-zinc-800 text-xl font-bold">-</button>
                <div className="min-w-[3rem] text-center">
                  <p className="text-lg font-black text-yellow-300">{offset > 0 ? `+${offset}` : offset}</p>
                  <p className="text-[8px] font-bold text-zinc-500">SEM</p>
                </div>
                <button onClick={() => setOffset(prev => prev + 1)} className="h-10 w-10 rounded-lg bg-zinc-800 text-xl font-bold">+</button>
              </div>
            </div>

            <button onClick={() => setFormato(f => f === 'american' ? 'latin' : 'american')} className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-xs font-black uppercase text-zinc-300">
              {formato === 'american' ? 'Cifrado americano' : 'Sistema latino'}
            </button>

            <div>
              <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">Opacidad video: {Math.round(previewOpacity * 100)}%</p>
              <input type="range" min="0" max="1" step="0.1" value={previewOpacity} onChange={(e) => setPreviewOpacity(parseFloat(e.target.value))} className="w-full accent-violet-500" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StageDisplayMusicos;
