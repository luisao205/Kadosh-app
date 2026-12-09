import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { doc, getDoc, getDocFromServer, onSnapshot, updateDoc, collection, addDoc, getDocs } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { Calendar, Music, Users, ArrowLeft, Play, Mic2, Tag, FileText, Info, Printer, MessageSquare, Send, Trash2, Clock, CheckCircle2, XCircle, Clock4, Presentation, Monitor, AlertCircle, Pause, SkipBack, SkipForward, PlayCircle, X, ChevronDown, ListMusic, SlidersHorizontal, Volume2, VolumeX, Cake, Edit3, Radio, RefreshCw } from 'lucide-react';
import { calcularOffsetSemitonos, transponerNota, traducirAcorde } from '../../utils/musicCore';
import { parsearCancion } from '../../utils/songParser';
import { getEventChoirsForSong, getEventSingerForSong, getSingerTone, getSongBaseKey } from '../../utils/songAssignments';
import { getEventSetlistItems, getEventSongIds } from '../../utils/setlistUtils';
import { useFeedback } from '../ui/FeedbackProvider';

const readMusicianLocal = (key, fallback) => {
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = window.localStorage.getItem(key);
    return saved === null ? fallback : JSON.parse(saved);
  } catch {
    return fallback;
  }
};

const writeMusicianLocal = (key, value) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Preferencias locales de ensayo; no afectan datos remotos.
  }
};

const AREAS_RESPONSABLES = ['Responsable general', 'Alabanza', 'Multimedia', 'Sonido', 'Predicacion', 'Direccion'];

const SetlistViewer = ({ user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = location.state?.returnTo || '/eventos';
  const feedback = useFeedback();
  const showToast = (message, type = 'error') => {
    if (feedback && typeof feedback.notify === 'function') {
      feedback.notify(message, { type });
    } else {
      console.warn(`[${type}] ${message}`);
    }
  };
  const [loadError, setLoadError] = useState(null);
  const ensayoQueryRequested = new URLSearchParams(location.search).get('modo') === 'ensayo';
  const [evento, setEvento] = useState(null);
  const [canciones, setCanciones] = useState([]);
  const [equipo, setEquipo] = useState([]);
  const [loading, setLoading] = useState(true);
  const [comentario, setComentario] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState(null);
  const [isSubmittingRSVP, setIsSubmittingRSVP] = useState(false);

  // Estados para Reproductor Modo Ensayo (Mini Spotify)
  const [showEnsayoPlayer, setShowEnsayoPlayer] = useState(false);
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [ensayoIsPlaying, setEnsayoIsPlaying] = useState(false);
  const [ensayoProgress, setEnsayoProgress] = useState(0);
  const [ensayoDuration, setEnsayoDuration] = useState(0);
  const ensayoAudioRef = useRef(null);
  const [showControladorMenu, setShowControladorMenu] = useState(false);
  const ensayoAudioRefs = useRef({});
  const notacion = user?.preferencias?.notacion || 'sharps';
  const [ensayoMutes, setEnsayoMutes] = useState({});
  const [ensayoVolumes, setEnsayoVolumes] = useState({});
  const [ensayoFontScale, setEnsayoFontScale] = useState(() => readMusicianLocal('kadosh.musicos.fontSize', 1));
  const [ensayoShowChords, setEnsayoShowChords] = useState(() => readMusicianLocal('kadosh.musicos.showChords', true));
  const [ensayoChordFormat, setEnsayoChordFormat] = useState(() => readMusicianLocal('kadosh.musicos.chordFormat', user?.preferencias?.formatoAcordes || 'american'));
  const [ensayoAccidentalPreference, setEnsayoAccidentalPreference] = useState(() => readMusicianLocal('kadosh.musicos.accidentalPreference', user?.preferencias?.notacion || 'sharps'));
  const [ensayoLocalTranspose, setEnsayoLocalTranspose] = useState(() => readMusicianLocal('kadosh.musicos.localTranspose', 0));

  const formatoAcordes = user?.preferencias?.formatoAcordes || 'american';

  useEffect(() => writeMusicianLocal('kadosh.musicos.fontSize', ensayoFontScale), [ensayoFontScale]);
  useEffect(() => writeMusicianLocal('kadosh.musicos.showChords', ensayoShowChords), [ensayoShowChords]);
  useEffect(() => writeMusicianLocal('kadosh.musicos.chordFormat', ensayoChordFormat), [ensayoChordFormat]);
  useEffect(() => writeMusicianLocal('kadosh.musicos.accidentalPreference', ensayoAccidentalPreference), [ensayoAccidentalPreference]);
  useEffect(() => writeMusicianLocal('kadosh.musicos.localTranspose', ensayoLocalTranspose), [ensayoLocalTranspose]);

  const handleOpenScreen = (path) => {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile) navigate(path);
    else window.open(path, '_blank');
    setShowControladorMenu(false);
  };

  const handleRetry = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let snap = null;
      try {
        snap = await getDocFromServer(doc(db, 'eventos', id));
      } catch (serverErr) {
        console.warn('Reintento getDocFromServer en SetlistViewer:', serverErr);
        if (serverErr.code === 'permission-denied') {
          setLoadError('Permiso denegado: Tu usuario no tiene autorización en Firebase para ver este setlist.');
          setLoading(false);
          return;
        } else if (serverErr.code === 'unavailable') {
          setLoadError('Servidor no disponible: Revisa tu conexión a internet.');
          setLoading(false);
          return;
        }
      }

      if (!snap || !snap.exists()) {
        try {
          snap = await getDoc(doc(db, 'eventos', id));
        } catch {}
      }

      if (snap && snap.exists()) {
        const eventoData = { id: snap.id, ...snap.data() };
        setEvento(eventoData);
        setLoadError(null);
      } else {
        setEvento(null);
        setLoadError('El evento solicitado no fue encontrado en el servidor.');
      }
    } catch (err) {
      console.error('Error en reintento manual:', err);
      setLoadError(err.message || 'Error al revalidar con el servidor.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const cleanId = String(id || '').trim();
    if (!cleanId) {
      const msg = 'El identificador del evento no es válido.';
      setLoadError(msg);
      showToast(msg, 'error');
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setLoadError(null);

    const unsub = onSnapshot(
      doc(db, 'eventos', cleanId),
      async (snap) => {
        const fromCache = Boolean(snap.metadata?.fromCache);
        if (snap.exists()) {
          const eventoData = { id: snap.id, ...snap.data() };
          setEvento(eventoData);
          setLoadError(null);
          setLoading(false);

          const songIds = getEventSongIds(eventoData);
          const uniqueSongIds = [...new Set(songIds)];

          if (uniqueSongIds.length > 0) {
            try {
              const cancionesPromises = uniqueSongIds.map(async (songId) => {
                try {
                  let sSnap = await getDoc(doc(db, 'canciones', songId));
                  if (!sSnap.exists()) {
                    try {
                      sSnap = await getDocFromServer(doc(db, 'canciones', songId));
                    } catch {}
                  }
                  return sSnap.exists() ? { id: sSnap.id, ...sSnap.data() } : { id: songId, titulo: 'Canción no disponible' };
                } catch (err) {
                  console.warn(`Error al cargar canción ${songId}:`, err);
                  return { id: songId, titulo: 'Error al cargar canción' };
                }
              });
              const cancionesSnaps = await Promise.all(cancionesPromises);
              setCanciones(cancionesSnaps.filter(Boolean));
            } catch (cancionesErr) {
              console.warn('Error cargando canciones:', cancionesErr);
            }
          } else {
            setCanciones([]);
          }

          const responsibleIds = [
            ...Object.values(eventoData.responsables || {}),
            eventoData.predicadorId || eventoData.responsables?.Predicacion || eventoData.predicadorAsignado
          ].filter(Boolean);
          const equipoBase = Array.isArray(eventoData.equipo) ? eventoData.equipo : [];
          const equipoLookupItems = [
            ...equipoBase,
            ...responsibleIds
              .filter(uid => !equipoBase.some(item => (typeof item === 'string' ? item : item.id) === uid))
              .map(uid => ({ id: uid, rol: 'Responsable' }))
          ];

          if (equipoLookupItems.length > 0) {
            try {
              const equipoPromises = equipoLookupItems.map(async (item) => {
                const userId = typeof item === 'string' ? item : item.id;
                try {
                  const uSnap = await getDoc(doc(db, 'usuarios', userId));
                  return { id: uSnap.id, ...uSnap.data() };
                } catch {
                  return { id: userId, nombre: userId };
                }
              });
              const equipoSnaps = await Promise.all(equipoPromises);
              setEquipo(equipoSnaps.map((snapUser, index) => {
                const item = equipoLookupItems[index];
                const rolAsignado = typeof item === 'string' ? null : item.rol;
                return { ...snapUser, rolAsignado };
              }));
            } catch (equipoErr) {
              console.warn('Error cargando equipo:', equipoErr);
            }
          }
        } else {
          if (fromCache) {
            console.log('Esperando respuesta del servidor para:', cleanId);
            getDocFromServer(doc(db, 'eventos', id))
              .then(serverSnap => {
                if (serverSnap.exists()) {
                  setEvento({ id: serverSnap.id, ...serverSnap.data() });
                  setLoadError(null);
                  setLoading(false);
                } else {
                  setEvento(null);
                  const msg = 'El evento solicitado no fue encontrado en el servidor.';
          setLoadError(msg);
          showToast(msg, 'error');
          setLoading(false);
                }
              })
              .catch(serverErr => {
                console.warn('Reintento getDocFromServer en SetlistViewer:', serverErr);
                if (serverErr.code === 'permission-denied') {
                  setLoadError('Permiso denegado: Tu usuario no tiene autorización en Firebase para ver este setlist.');
                } else if (serverErr.code === 'unavailable') {
                  setLoadError('Servidor no disponible: Revisa tu conexión a internet.');
                } else {
                  setLoadError(`Error al consultar servidor: ${serverErr.message}`);
                }
                setLoading(false);
              });
          } else {
            setEvento(null);
            setLoadError('El evento solicitado no fue encontrado en el servidor.');
            setLoading(false);
          }
        }
      },
      (error) => {
        console.error('Error de suscripción Firestore en SetlistViewer:', error);
        setEvento(null);
        if (error.code === 'permission-denied') {
          setLoadError('Permiso denegado: Tu usuario no tiene autorización en Firebase para ver este setlist.');
        } else if (error.code === 'unavailable') {
          setLoadError('Servidor no disponible: Revisa tu conexión a internet.');
        } else {
          setLoadError(`Error de Firestore: ${error.message}`);
        }
        setLoading(false);
      }
    );

    return () => unsub();
  }, [id]);

  // Bloquear el scroll del fondo cuando el Ensayo está abierto
  useEffect(() => {
    if (showEnsayoPlayer) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = 'unset';
    return () => { document.body.style.overflow = 'unset'; };
  }, [showEnsayoPlayer]);

  const playlist = useMemo(() => {
    if (!evento) return [];
    const items = getEventSetlistItems(evento);
    const validSongs = [];
    items.forEach(item => {
      if (item.type === 'song') {
        const c = canciones.find(x => x.id === item.value);
        if (c) validSongs.push(c);
      }
    });
    return validSongs;
  }, [evento, canciones]);

  useEffect(() => {
    if (!ensayoQueryRequested || loading) return;

    const params = new URLSearchParams(location.search);
    params.delete('modo');
    const cleanSearch = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: cleanSearch ? `?${cleanSearch}` : '',
      },
      { replace: true, state: location.state }
    );

    if (playlist.length > 0) {
      setCurrentTrackIdx(0);
      setShowEnsayoPlayer(true);
    }
  }, [ensayoQueryRequested, loading, location.pathname, location.search, location.state, navigate, playlist.length]);

  const ensayoSummary = useMemo(() => {
    if (!evento) return { readyCount: 0, total: 0 };
    const items = getEventSetlistItems(evento);
    const songItems = items
      .filter(item => item.type === 'song')
      .map((item, index) => ({ ...item, idLocal: item.idLocal || `${item.value}_${index}` }));
    const checklist = evento.ensayoChecklist || {};
    const readyCount = songItems.filter(item => {
      const check = checklist[item.idLocal] || checklist[item.value] || {};
      return check.repasada && check.tonoConfirmado && check.entradaDefinida && check.finalDefinido;
    }).length;
    return { readyCount, total: songItems.length };
  }, [evento]);

  const responsibleNames = useMemo(() => {
    const grouped = AREAS_RESPONSABLES.reduce((acc, area) => {
      const uid = area === 'Predicacion'
        ? (evento?.predicadorId || evento?.responsables?.Predicacion || evento?.predicadorAsignado)
        : evento?.responsables?.[area];
      const responsible = uid ? equipo.find(u => u.id === uid) : null;
      if (!responsible) return acc;
      if (!acc[uid]) acc[uid] = { uid, nombre: responsible.nombre, areas: [] };
      acc[uid].areas.push(area);
      return acc;
    }, {});
    const result = Object.values(grouped);
    if (!result.some(item => item.areas.includes('Predicacion')) && typeof evento?.predicador === 'string' && evento.predicador.trim()) {
      result.push({ uid: 'legacy-preacher', nombre: evento.predicador, areas: ['Predicacion'] });
    }
    return result;
  }, [evento, equipo]);

  const cumpleanerosHoy = useMemo(() => {
    if (!evento || !evento.fecha || equipo.length === 0) return [];
    // Tomamos la fecha del evento considerando zona horaria local
    const eventDate = new Date(evento.fecha);
    const evMonth = eventDate.getMonth() + 1;
    const evDay = eventDate.getDate();

    return equipo.filter(u => {
      if (!u.fechaNacimiento) return false;
      const [y, m, d] = u.fechaNacimiento.split('-');
      return parseInt(m) === evMonth && parseInt(d) === evDay;
    });
  }, [evento, equipo]);

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!comentario.trim()) return;
    
    setIsSubmittingComment(true);
    const nuevoComentario = {
      id: Date.now().toString(),
      autor: user?.nombre || 'Usuario',
      foto: user?.fotoPerfil || null,
      autorId: user?.uid,
      texto: comentario.trim(),
      fecha: new Date().toISOString()
    };

    try {
      const eventoRef = doc(db, 'eventos', id);
      const eventoSnap = await getDoc(eventoRef);
      const comentariosActuales = eventoSnap.data().comentarios || [];
      const nuevosComentarios = [...comentariosActuales, nuevoComentario];
      await updateDoc(eventoRef, { comentarios: nuevosComentarios });
      setEvento(prev => ({ ...prev, comentarios: nuevosComentarios }));
      setComentario('');
      
      const destinatarios = eventoSnap.data().equipo?.map(item => typeof item === 'string' ? item : item.id) || [];
      await addDoc(collection(db, 'notificaciones'), {
        titulo: `Muro de Ensayo`,
        mensaje: `${user.nombre} dice: ${comentario.trim()}`,
        destinatarios,
        emisorId: user.uid,
        fechaCreacion: new Date().toISOString()
      });
    } catch (error) {
      console.error(error);
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const confirmDeleteComment = async () => {
    if (!commentToDelete) return;
    try {
      const eventoRef = doc(db, 'eventos', id);
      const eventoSnap = await getDoc(eventoRef);
      const comentariosActuales = eventoSnap.data().comentarios || [];
      const nuevosComentarios = comentariosActuales.filter(c => c.id !== commentToDelete);
      await updateDoc(eventoRef, { comentarios: nuevosComentarios });
      setEvento(prev => ({ ...prev, comentarios: nuevosComentarios }));
    } catch (error) {
      console.error(error);
    } finally {
      setCommentToDelete(null);
    }
  };

  const calcularOffset = calcularOffsetSemitonos;

  const responderRSVP = async (respuesta) => {
    if (isSubmittingRSVP) return;
    setIsSubmittingRSVP(true);
    let guardadoExitoso = false;

    try {
      await updateDoc(doc(db, 'eventos', id), { [`estadoAsistencia.${user.uid}`]: respuesta });
      setEvento(prev => ({
        ...prev,
        estadoAsistencia: {
          ...(prev?.estadoAsistencia || {}),
          [user.uid]: respuesta
        }
      }));
      guardadoExitoso = true;
      showToast(
        respuesta === 'confirmado' ? '¡Asistencia confirmada!' : 'Has indicado que no podrás asistir.',
        'success'
      );
    } catch (error) {
      console.error('Error al guardar respuesta RSVP:', error);
      showToast('No se pudo guardar tu respuesta. Comprueba tu conexión e intenta de nuevo.', 'error');
      setIsSubmittingRSVP(false);
      return;
    }

    if (guardadoExitoso) {
      try {
        let sugerenciaMsg = '';
        if (respuesta === 'rechazado') {
          const miAsignacion = equipo.find(u => u.id === user.uid);
          const miRol = miAsignacion?.rolAsignado || (user.instrumentos && user.instrumentos[0]);

          if (miRol) {
            const usuariosSnap = await getDocs(collection(db, 'usuarios'));
            const disponibles = [];
            usuariosSnap.forEach(usuarioDoc => {
              const u = usuarioDoc.data();
              if (usuarioDoc.id !== user.uid && !u.sinAcceso && u.instrumentos?.includes(miRol)) {
                const yaConvocado = equipo.some(eq => eq.id === usuarioDoc.id);
                if (!yaConvocado) disponibles.push(u.nombre.split(' ')[0]);
              }
            });
            if (disponibles.length > 0) sugerenciaMsg = `\n💡 Tienes a ${disponibles.join(', ')} disponible(s) en ${miRol}.`;
            else sugerenciaMsg = `\n⚠️ No hay otros músicos registrados en ${miRol}.`;
          }
        }

        await addDoc(collection(db, 'notificaciones'), {
          titulo: 'Respuesta de Convocatoria',
          mensaje: `${user.nombre} ha ${respuesta === 'confirmado' ? 'confirmado ✅' : 'rechazado ❌'} su asistencia.${sugerenciaMsg}`,
          destinatarios: ['admin', 'dueño'],
          emisorId: user.uid,
          url: `/setlist/${id}`,
          fechaCreacion: new Date().toISOString()
        });
      } catch (notifErr) {
        console.warn('Error enviando notificación tras guardar respuesta de RSVP:', notifErr);
      } finally {
        setIsSubmittingRSVP(false);
      }
    }
  };

  const handleCambiarRespuesta = async (nuevaRespuesta) => {
    if (isSubmittingRSVP) return;
    const accionTexto = nuevaRespuesta === 'confirmado' ? 'confirmar tu asistencia' : 'indicar que no podrás asistir';
    let confirmed = false;
    if (feedback && typeof feedback.confirm === 'function') {
      confirmed = await feedback.confirm({
        title: '¿Cambiar tu respuesta?',
        message: `¿Estás seguro de que deseas ${accionTexto} a este evento?`,
        confirmLabel: 'Sí, cambiar',
        cancelLabel: 'Cancelar',
        variant: nuevaRespuesta === 'rechazado' ? 'danger' : 'default'
      });
    } else {
      confirmed = window.confirm(`¿Estás seguro de que deseas ${accionTexto}?`);
    }
    if (!confirmed) return;
    await responderRSVP(nuevaRespuesta);
  };

  const stopEnsayoAll = () => {
    if (ensayoAudioRef.current) {
      ensayoAudioRef.current.pause();
      ensayoAudioRef.current.currentTime = 0;
    }
    Object.values(ensayoAudioRefs.current).filter(Boolean).forEach(t => {
      t.pause();
      t.currentTime = 0;
    });
    setEnsayoIsPlaying(false);
    setEnsayoProgress(0);
  };

  useEffect(() => {
    stopEnsayoAll();
    setEnsayoMutes({});
    setEnsayoVolumes({});
  }, [currentTrackIdx, showEnsayoPlayer]);

  const toggleEnsayoPlay = () => {
    const currentSong = playlist[currentTrackIdx];
    const isMulti = currentSong?.multitracks?.length > 0;
    const hasAudio = isMulti || currentSong?.audioUrl;
    if (!hasAudio) return;

    if (isMulti) {
      const tracks = Object.values(ensayoAudioRefs.current).filter(Boolean);
      if (ensayoIsPlaying) tracks.forEach(t => t.pause());
      else tracks.forEach(t => t.play().catch(e => console.error(e)));
    } else {
      if (ensayoAudioRef.current) {
        if (ensayoIsPlaying) ensayoAudioRef.current.pause();
        else ensayoAudioRef.current.play().catch(e => console.error(e));
      }
    }
    setEnsayoIsPlaying(!ensayoIsPlaying);
  };

  const handleEnsayoSeek = (e) => {
    const val = Number(e.target.value);
    const isMulti = playlist[currentTrackIdx]?.multitracks?.length > 0;
    if (isMulti) Object.values(ensayoAudioRefs.current).filter(Boolean).forEach(t => t.currentTime = val);
    else if (ensayoAudioRef.current) ensayoAudioRef.current.currentTime = val;
    setEnsayoProgress(val);
  };

  const toggleEnsayoMute = (trackId) => {
    setEnsayoMutes(prev => {
      const isMuted = !prev[trackId];
      if (ensayoAudioRefs.current[trackId]) ensayoAudioRefs.current[trackId].muted = isMuted;
      return { ...prev, [trackId]: isMuted };
    });
  };

  const handleEnsayoVolume = (trackId, vol) => {
    setEnsayoVolumes(prev => ({ ...prev, [trackId]: vol }));
    if (ensayoAudioRefs.current[trackId]) ensayoAudioRefs.current[trackId].volume = vol;
  };

  const formatTime = (time) => {
    if (!time || isNaN(time)) return "00:00";
    const min = Math.floor(time / 60);
    const sec = Math.floor(time % 60);
    return `${min}:${sec < 10 ? '0' : ''}${sec}`;
  };

  // ----- LOGICA DEL MODO ENSAYO (Extraída para mayor limpieza) -----
  const currentEnsayoSong = playlist[currentTrackIdx];
  const isEnsayoMulti = currentEnsayoSong?.multitracks?.length > 0;
  const hasEnsayoAudio = isEnsayoMulti || currentEnsayoSong?.audioUrl;
  
  let ensayoOffset = 0;
  const ensayoBaseKey = getSongBaseKey(currentEnsayoSong);
  let ensayoTonoFinal = ensayoBaseKey;
  const cantanteAsignadoEnsayo = getEventSingerForSong(evento, currentEnsayoSong?.id);
  const tonoAsignadoEnsayo = getSingerTone(currentEnsayoSong, cantanteAsignadoEnsayo);
  if (tonoAsignadoEnsayo) {
    ensayoTonoFinal = tonoAsignadoEnsayo;
    ensayoOffset = calcularOffset(ensayoBaseKey, ensayoTonoFinal);
  }
  const ensayoEffectiveOffset = ensayoOffset + ensayoLocalTranspose;
  const ensayoVistaActual = currentEnsayoSong
    ? transponerNota(ensayoTonoFinal || ensayoBaseKey, ensayoLocalTranspose)
    : '';
  const ensayoSeccionesParsed = currentEnsayoSong ? parsearCancion(currentEnsayoSong.letraRaw) : [];

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center h-64 text-zinc-500 font-bold animate-pulse gap-3">
        <Clock className="animate-spin text-rose-500" size={28} />
        <span>Cargando Setlist...</span>
      </div>
    );
  }

  if (!evento) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 rounded-3xl border border-white/10 bg-zinc-900/60 backdrop-blur-md text-center shadow-xl">
        <AlertCircle size={44} className="mx-auto text-amber-400 mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Setlist no disponible</h2>
        <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
          {loadError || 'No se pudo cargar la información del evento o el setlist solicitado.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={handleRetry}
            className="kp-button-primary px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm"
          >
            <RefreshCw size={16} /> Reintentar
          </button>
          <button
            type="button"
            onClick={() => navigate(returnTo)}
            className="kp-button-secondary px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2"
          >
            <ArrowLeft size={16} /> Volver a Eventos
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="print:hidden max-w-5xl mx-auto animate-in fade-in duration-500 pb-12">
      {/* Cabecera */}
      <header className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-rose-100 text-rose-700 rounded-2xl">
            <Calendar size={28} />
          </div>
          <div>
            <h1 className="text-3xl font-black text-zinc-900 dark:text-white tracking-tight">{evento?.titulo || 'Sin título'}</h1>
            <div className="flex flex-wrap items-center gap-3 mt-2">
              <span className="text-zinc-600 dark:text-zinc-300 text-sm font-bold capitalize flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-lg">
                <Clock size={14} /> Evento: {evento?.fecha ? new Date(evento.fecha).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'Fecha no definida'}
              </span>
              {evento?.fechaEnsayo && (
                <span className="text-emerald-700 dark:text-emerald-400 text-sm font-bold capitalize flex items-center gap-1 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 px-2 py-1 rounded-lg">
                  <Clock size={14} /> Ensayo: {new Date(evento.fechaEnsayo).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              {evento?.tipoEvento && (
                <span className="text-violet-600 dark:text-violet-400 text-sm font-bold flex items-center gap-1 bg-violet-50 dark:bg-violet-500/10 border border-violet-100 dark:border-violet-500/20 px-2 py-1 rounded-lg"><Tag size={14}/> {evento.tipoEvento}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
          {playlist.some(song => (Array.isArray(song?.multitracks) && song.multitracks.some(track => track?.url)) || song?.audioUrl) && (
            <button onClick={() => navigate(`/multitrack-live/${id}`)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-600 text-white rounded-xl hover:bg-sky-500 font-bold text-sm shadow-sm transition-colors active:scale-95 w-full sm:w-max">
              <Radio size={16} /> Multitrack Live
            </button>
          )}
          {playlist.length > 0 && (
            <button onClick={() => { setShowEnsayoPlayer(true); setCurrentTrackIdx(0); }} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 font-bold text-sm shadow-sm transition-colors active:scale-95 w-full sm:w-max animate-pulse">
              <PlayCircle size={16} /> Modo Ensayo
            </button>
          )}
                      {/* 🎮 MENU DE CONTROLADOR: Ahora musicos también tienen acceso limitado */}
            {(user?.rol === 'admin' || user?.rol === 'dueño' || user?.rol === 'multimedia' || user?.rol === 'musico') && (
            <div className="relative w-full sm:w-max">
              <button onClick={() => setShowControladorMenu(!showControladorMenu)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-violet-600 text-white rounded-xl hover:bg-violet-700 font-bold text-sm shadow-sm transition-colors active:scale-95 w-full sm:w-max">
                <Monitor size={16} /> Controlador <ChevronDown size={14} className={`transition-transform ${showControladorMenu ? 'rotate-180' : ''}`} />
              </button>
              {showControladorMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowControladorMenu(false)}></div>
                  <div className="absolute top-full right-0 sm:left-0 sm:right-auto mt-2 w-56 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl rounded-xl p-2 z-50 animate-in fade-in zoom-in-95">
                    {/* Solo Admin/Dueño/Multimedia ven el Controlador General */}
                      {(user?.rol === 'admin' || user?.rol === 'dueño' || user?.rol === 'multimedia') && (
                        <button onClick={() => navigate(`/control-proyector/${id}`, { state: { returnTo: `/setlist/${id}` } })} className="w-full text-left px-3 py-2.5 text-sm font-bold text-zinc-700 dark:text-zinc-300 hover:bg-violet-50 dark:hover:bg-violet-500/10 hover:text-violet-700 dark:hover:text-violet-400 rounded-lg flex items-center gap-2 transition-colors">
                          <Monitor size={16} /> Controlador General
                        </button>
                      )}
                      {/* Los retornos de pantalla son para todos (Musicos y Cantantes) */}
                    <button onClick={() => handleOpenScreen(`/retorno/${id}`)} className="w-full text-left px-3 py-2.5 text-sm font-bold text-zinc-700 dark:text-zinc-300 hover:bg-violet-50 dark:hover:bg-violet-500/10 hover:text-violet-700 dark:hover:text-violet-400 rounded-lg flex items-center gap-2 transition-colors mt-1">
                      <Mic2 size={16} /> Retorno Cantantes
                    </button>
                    <button onClick={() => handleOpenScreen(`/retorno-musicos/${id}`)} className="w-full text-left px-3 py-2.5 text-sm font-bold text-zinc-700 dark:text-zinc-300 hover:bg-violet-50 dark:hover:bg-violet-500/10 hover:text-violet-700 dark:hover:text-violet-400 rounded-lg flex items-center gap-2 transition-colors mt-1">
                      <Music size={16} /> Retorno Musicos
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <button onClick={() => handleOpenScreen(`/proyector/${id}`)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-zinc-900 text-white rounded-xl hover:bg-zinc-800 font-bold text-sm shadow-sm transition-colors active:scale-95 w-full sm:w-max">
            <Presentation size={16} /> Proyector
          </button>
          <button onClick={() => window.print()} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 font-bold text-sm shadow-sm transition-colors active:scale-95 w-full sm:w-max">
            <Printer size={16} /> Imprimir PDF
          </button>
          <button onClick={() => navigate(returnTo)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 font-bold text-sm text-zinc-700 dark:text-zinc-300 shadow-sm transition-colors active:scale-95 w-full sm:w-max">
            <ArrowLeft size={16} /> Volver
          </button>
        </div>
      </header>

      {/* Tarjeta de Convocatoria y Asistencia para el músico convocado */}
      {(() => {
        const isUserConvocated = Boolean(
          user?.uid && (
            evento?.estadoAsistencia?.[user.uid] !== undefined ||
            (Array.isArray(evento?.equipo) && evento.equipo.some(item => (typeof item === 'string' ? item === user.uid : item?.id === user.uid)))
          )
        );
        if (!isUserConvocated) return null;

        const miEstado = evento?.estadoAsistencia?.[user?.uid] || 'pendiente';
        const isEventActive = !evento?.completado && evento?.estado !== 'cancelado';

        return (
          <section className="mb-8 rounded-3xl border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-950/60 backdrop-blur-md p-4 sm:p-5 shadow-sm transition-all">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-3 rounded-2xl flex items-center justify-center ${
                  miEstado === 'confirmado'
                    ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400'
                    : miEstado === 'rechazado'
                    ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                    : 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400 animate-pulse'
                }`}>
                  {miEstado === 'confirmado' ? (
                    <CheckCircle2 size={24} />
                  ) : miEstado === 'rechazado' ? (
                    <XCircle size={24} />
                  ) : (
                    <AlertCircle size={24} />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Tu Participación</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider ${
                      miEstado === 'confirmado'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                        : miEstado === 'rechazado'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                    }`}>
                      {miEstado === 'confirmado' ? 'Confirmado' : miEstado === 'rechazado' ? 'No asistiré' : 'Pendiente de respuesta'}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 mt-0.5">
                    {miEstado === 'confirmado'
                      ? 'Confirmaste tu asistencia a este evento. ¡Contamos contigo!'
                      : miEstado === 'rechazado'
                      ? 'Has indicado que no podrás asistir a este evento.'
                      : 'Fuiste convocado a este evento. Por favor confirma si podrás asistir.'}
                  </p>
                </div>
              </div>

              {/* Botones de acción y rectificación */}
              {isEventActive && (
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                  {miEstado === 'pendiente' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => responderRSVP('rechazado')}
                        disabled={isSubmittingRSVP}
                        className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 text-zinc-700 dark:text-zinc-300 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {isSubmittingRSVP ? <Clock className="animate-spin" size={16} /> : <XCircle size={16} />}
                        No podré asistir
                      </button>
                      <button
                        type="button"
                        onClick={() => responderRSVP('confirmado')}
                        disabled={isSubmittingRSVP}
                        className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md shadow-emerald-600/20 disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {isSubmittingRSVP ? <Clock className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
                        Sí, confirmo asistencia
                      </button>
                    </>
                  ) : miEstado === 'confirmado' ? (
                    <button
                      type="button"
                      onClick={() => handleCambiarRespuesta('rechazado')}
                      disabled={isSubmittingRSVP}
                      className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-zinc-100 dark:bg-zinc-800/80 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {isSubmittingRSVP ? <Clock className="animate-spin" size={16} /> : <XCircle size={16} />}
                      Cambiar a: No podré asistir
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCambiarRespuesta('confirmado')}
                      disabled={isSubmittingRSVP}
                      className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-zinc-100 dark:bg-zinc-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 dark:hover:text-emerald-400 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {isSubmittingRSVP ? <Clock className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
                      Cambiar a: Sí, confirmo asistencia
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {(responsibleNames.length > 0 || ensayoSummary.total > 0) && (
        <section className="mb-8 rounded-3xl border border-white/10 bg-zinc-950/45 p-4 md:p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            {ensayoSummary.total > 0 && (
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">Checklist de ensayo</p>
                <p className="mt-1 text-lg font-black text-zinc-100">{ensayoSummary.readyCount} de {ensayoSummary.total} canciones listas</p>
              </div>
            )}
            {responsibleNames.length > 0 && (
              <div className="flex flex-wrap gap-2 md:justify-end">
                {responsibleNames.map(item => (
                  <span key={`${item.area}-${item.nombre}`} className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-violet-300">
                    {item.nombre}: {item.areas.join(' · ')}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Setlist y Notas Generales */}
        <div className="lg:col-span-2 space-y-4">
          
          {evento.notas && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-4 shadow-sm">
              <h3 className="text-amber-800 dark:text-amber-400 font-bold text-sm flex items-center gap-1.5 mb-2"><Info size={16}/> Instrucciones del Director</h3>
              <p className="text-amber-900/80 dark:text-amber-400/80 text-sm whitespace-pre-wrap font-medium">{evento.notas}</p>
            </div>
          )}

          {cumpleanerosHoy.length > 0 && (
            <div className="bg-pink-50 dark:bg-pink-900/20 border border-pink-200 dark:border-pink-800/50 rounded-2xl p-4 shadow-sm mb-4 animate-in slide-in-from-top-4">
              <h3 className="text-pink-800 dark:text-pink-400 font-black text-sm flex items-center gap-1.5 mb-1"><Cake size={18}/> ¡Doble Celebración!</h3>
              <p className="text-pink-900/80 dark:text-pink-400/80 text-sm font-medium">En este evento cumple años <b className="text-pink-700 dark:text-pink-300 uppercase">{cumpleanerosHoy.map(c => c.nombre.split(' ')[0]).join(', ')}</b>. ¡Que no se les olvide cantar el Cumpleaños Feliz! 🎉</p>
            </div>
          )}

          <h2 className="text-lg font-bold text-zinc-900 dark:text-white mb-4 flex items-center gap-2"><Music size={20} className="text-blue-600 dark:text-blue-400" /> Repertorio del Día</h2>
          
          {getEventSetlistItems(evento).length === 0 ? (
            <p className="text-zinc-500 dark:text-zinc-400 text-sm p-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200 dark:border-zinc-800">El repertorio está vacío.</p>
          ) : (
            <div className="space-y-3">
              {(() => {
                const setlistItems = getEventSetlistItems(evento);
                let songCounter = 1;
                
                return setlistItems.map((item, index) => {
                  if (item.type === 'note') {
                    const isHeader = item.value.startsWith('Mic') || item.value === item.value.toUpperCase();
                    return (
                      <div key={item.idLocal || index} className={`rounded-xl p-3 flex items-center gap-3 ${isHeader ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800/50 border shadow-sm my-2' : 'bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 border-dashed'}`}>
                        {isHeader ? <Mic2 size={18} className="text-indigo-600 dark:text-indigo-400" /> : <FileText size={16} className="text-zinc-400" />}
                        <span className={`text-sm ${isHeader ? 'font-black text-indigo-800 dark:text-indigo-300 tracking-wide uppercase' : 'font-bold text-zinc-700 dark:text-zinc-400 italic'}`}>{item.value}</span>
                      </div>
                    );
                  }

                  const cancion = canciones.find(c => c.id === item.value);
                  if (!cancion) return null;
                  const currCount = songCounter++;
                  
                  const cantanteAsignado = getEventSingerForSong(evento, cancion.id);
                  const tonoFinal = getSingerTone(cancion, cantanteAsignado) || getSongBaseKey(cancion);
                  const corosAsignados = getEventChoirsForSong(evento, cancion.id);

                  return (
                    <div key={item.idLocal || index} className="bg-white dark:bg-zinc-900 p-4 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 flex items-center justify-between group hover:border-blue-300 dark:hover:border-blue-500/50 transition-colors">
                      <div className="flex items-center gap-4 overflow-hidden">
                        <div className="w-8 h-8 shrink-0 bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center font-black text-sm">{currCount}</div>
                        <div className="truncate">
                          <h3 className="font-bold text-zinc-900 dark:text-zinc-100 flex flex-wrap items-center gap-2">
                            <span className="truncate">{cancion.titulo}</span>
                            {cantanteAsignado && <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-100 dark:border-rose-500/20 tracking-wide uppercase">Voz: {cantanteAsignado.split(' ')[0]}</span>}
                            {corosAsignados.length > 0 && <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-500/20 tracking-wide uppercase">Coros: {corosAsignados.map(n => n.split(' ')[0]).join(', ')}</span>}
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1 mt-0.5"><Mic2 size={12}/> <span className="truncate">{cancion.artista}</span></p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right hidden sm:block">
                          <span className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded uppercase">{traducirAcorde(tonoFinal || 'C', formatoAcordes)}</span>
                          <span className="block text-[10px] font-bold text-zinc-400 mt-1">{cancion.bpm} BPM</span>
                        </div>
                        {user?.rol !== 'musico' && (
                          <button
                            onClick={() => navigate(`/editar/${cancion.id}`, { state: { returnTo: `/setlist/${id}` } })}
                            className="p-3 bg-zinc-100 text-zinc-600 hover:bg-blue-600 hover:text-white rounded-xl transition-all shadow-sm active:scale-95"
                            title="Editar cancion"
                          >
                            <Edit3 size={18} />
                          </button>
                        )}
                        <button onClick={() => { const cantante = getEventSingerForSong(evento, cancion.id); navigate(`/live/${cancion.id}?evento=${id}&modo=ensayo${cantante ? `&cantante=${encodeURIComponent(cantante)}` : ''}`); }} className="p-3 bg-green-100 text-green-700 hover:bg-green-600 hover:text-white rounded-xl transition-all shadow-sm active:scale-95" title="Abrir Teleprompter">
                          <Play size={18} className="ml-0.5" />
                        </button>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>

        {/* Equipo Convocado */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white mb-4 flex items-center gap-2"><Users size={20} className="text-indigo-600 dark:text-indigo-400" /> Equipo Convocado</h2>
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl shadow-sm border border-zinc-200 dark:border-zinc-800">
            {equipo.length === 0 ? <p className="text-zinc-500 dark:text-zinc-400 text-sm">Nadie ha sido convocado aún.</p> : (
              <div className="space-y-3">
                {equipo.map((u, index) => {
                  const estadoRSVP = evento.estadoAsistencia?.[u.id] || 'pendiente';
                  let rsvpIcon = <Clock4 size={14} className="text-amber-500" title="Pendiente" />;
                  if (estadoRSVP === 'confirmado') rsvpIcon = <CheckCircle2 size={14} className="text-green-500" title="Confirmado" />;
                  if (estadoRSVP === 'rechazado') rsvpIcon = <XCircle size={14} className="text-red-500" title="Rechazado" />;
                  return (
                  <div key={`${u.id}-${index}`} className="flex items-center gap-3 p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-100 dark:border-zinc-800">
                    <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 rounded-full flex items-center justify-center font-black text-sm uppercase">{u.nombre?.charAt(0) || '?'}</div>
                    <div>
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100 leading-tight">{u.nombre}</p>
                        {u.id === user?.uid ? (
                          <button 
                            onClick={() => responderRSVP(estadoRSVP === 'confirmado' ? 'rechazado' : 'confirmado')}
                            className="hover:scale-110 transition-transform cursor-pointer"
                            title="Haz clic para cambiar tu respuesta"
                          >
                            {rsvpIcon}
                          </button>
                        ) : ( rsvpIcon )}
                      </div>
                      <p className="text-[10px] text-zinc-500 font-medium mt-0.5 uppercase">
                        {u.rolAsignado ? (
                          <span className="text-indigo-600 dark:text-indigo-400 font-bold bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-500/20">Asignado: {u.rolAsignado}</span>
                        ) : (
                          u.instrumentos?.join(', ') || 'Sin instrumento asignado'
                        )}
                      </p>
                    </div>
                  </div>
                )})}
              </div>
            )}
          </div>
        </div>

        {/* Comentarios del Ensayo */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white mb-4 flex items-center gap-2"><MessageSquare size={20} className="text-amber-500" /> Muro del Evento</h2>
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl shadow-sm border border-zinc-200 dark:border-zinc-800 flex flex-col">
            
            <div className="space-y-4 mb-4 max-h-[300px] overflow-y-auto pr-2 [&::-webkit-scrollbar]:hidden">
              {!evento.comentarios || evento.comentarios.length === 0 ? (
                <p className="text-zinc-500 dark:text-zinc-400 text-sm text-center py-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-100 dark:border-zinc-800">No hay avisos aún. ¡Escribe algo para el equipo!</p>
              ) : (
                evento.comentarios.map(c => (
                  <div key={c.id} className="bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl p-3 border border-zinc-100 dark:border-zinc-800 relative group">
                    <div className="flex items-center gap-2 mb-1">
                      {c.foto ? (
                        <img src={c.foto} alt="Avatar" className="w-5 h-5 rounded-full object-cover shadow-sm" />
                      ) : (
                        <div className="w-5 h-5 bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-full flex items-center justify-center font-bold text-[10px] uppercase">{c.autor?.charAt(0) || '?'}</div>
                      )}
                      <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{c.autor}</span>
                      <span className="text-[10px] text-zinc-400 font-medium">{new Date(c.fecha).toLocaleDateString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <p className="text-sm text-zinc-800 dark:text-zinc-200 ml-7 leading-tight">{c.texto}</p>
                    
                     {(user?.rol === 'admin' || user?.rol === 'dueño' || user?.uid === c.autorId) && (
                      <button onClick={() => setCommentToDelete(c.id)} className="absolute top-2 right-2 text-zinc-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddComment} className="mt-auto pt-4 border-t border-zinc-100 dark:border-zinc-800 flex gap-2">
              <input type="text" value={comentario} onChange={e => setComentario(e.target.value)} placeholder="Escribe un aviso para el equipo..." className="flex-1 px-3 py-2.5 bg-zinc-50 dark:bg-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm focus:ring-2 focus:ring-amber-500 outline-none" />
              <button type="submit" disabled={isSubmittingComment || !comentario.trim()} className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white px-4 py-2 rounded-xl transition-colors active:scale-95 shadow-sm">
                <Send size={18} className="ml-0.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>

    {/* VISTA DE IMPRESION (Generación Automática del Documento Físico) */}
    <div className="hidden print:block bg-white text-black font-sans">
      <div className="break-after-page">
        <div className="text-center mb-8 border-b-4 border-black pb-6">
          <h1 className="text-5xl font-black uppercase tracking-tighter mb-2">{evento.titulo}</h1>
          <p className="text-xl font-bold text-gray-700">
            {new Date(evento.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {evento.tipoEvento && ` ? ${evento.tipoEvento}`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-12">
          <div>
            {evento.notas && (
              <div className="mb-8 p-5 border-2 border-black rounded-2xl bg-gray-50">
                <h3 className="font-black text-lg uppercase tracking-widest border-b-2 border-gray-300 pb-2 mb-3">Instrucciones del Director</h3>
                <p className="whitespace-pre-wrap text-sm font-medium">{evento.notas}</p>
              </div>
            )}

            <div className="mb-8">
              <h3 className="font-black text-lg uppercase tracking-widest border-b-2 border-black pb-2 mb-3">Equipo Convocado</h3>
              {equipo.length === 0 ? <p className="text-sm italic text-gray-500">Sin equipo asignado.</p> : (
                <ul className="space-y-2">
                  {equipo.map((u, i) => (
                    <li key={i} className="text-sm flex justify-between items-center border-b border-gray-200 pb-1">
                      <span className="font-bold">{u.nombre}</span>
                      <span className="text-xs font-bold bg-gray-200 px-2 py-0.5 rounded uppercase tracking-wider">{u.rolAsignado || u.instrumentos?.join(', ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {evento.comentarios && evento.comentarios.length > 0 && (
              <div>
                <h3 className="font-black text-lg uppercase tracking-widest border-b-2 border-black pb-2 mb-3">Muro del Evento</h3>
                <div className="space-y-3">
                  {evento.comentarios.map(c => (
                    <div key={c.id} className="p-3 border border-gray-300 rounded-xl bg-gray-50">
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">{c.autor}:</p>
                      <p className="text-sm font-medium leading-snug">{c.texto}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <h3 className="font-black text-lg uppercase tracking-widest border-b-2 border-black pb-2 mb-4">Orden del Repertorio</h3>
            <div className="space-y-4">
              {(() => {
                const setlistItems = getEventSetlistItems(evento);
                let count = 1;
                return setlistItems.map((item, idx) => {
                  if (item.type === 'note') {
                    const isHeader = item.value.startsWith('Mic') || item.value === item.value.toUpperCase();
                    return (
                      <div key={idx} className={`p-3 rounded-xl mt-4 ${isHeader ? 'bg-gray-200 border-2 border-gray-400 text-left' : 'border-2 border-dashed border-gray-400 text-center bg-gray-50'}`}>
                        <span className={`${isHeader ? 'font-black uppercase tracking-widest text-gray-800' : 'font-bold italic text-gray-600'}`}>{item.value}</span>
                      </div>
                    );
                  } else {
                    const cancion = canciones.find(c => c.id === item.value);
                    if (!cancion) return null;
                    
                    const cantanteAsignado = getEventSingerForSong(evento, cancion.id);
                    const tonoFinal = getSingerTone(cancion, cantanteAsignado) || getSongBaseKey(cancion);
                    const corosAsignados = getEventChoirsForSong(evento, cancion.id);

                    return (
                      <div key={idx} className="flex justify-between items-center p-3 border border-gray-300 rounded-xl shadow-sm">
                        <div className="flex items-center gap-3">
                          <span className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center text-sm font-black shrink-0">{count++}</span>
                          <div>
                            <p className="font-black text-base leading-tight">{cancion.titulo}</p>
                            {cantanteAsignado && <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mt-0.5">Voz: {cantanteAsignado.split(' ')[0]}</p>}
                            {corosAsignados.length > 0 && <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mt-0.5">Coros: {corosAsignados.map(n => n.split(' ')[0]).join(', ')}</p>}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-black text-xl border-2 border-black px-2 py-0.5 rounded-lg inline-block">{traducirAcorde(tonoFinal || 'C', formatoAcordes)}</span>
                        </div>
                      </div>
                    );
                  }
                });
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* Hojas de Canciones Formateadas */}
      <div>
        {(() => {
          const setlistItems = getEventSetlistItems(evento);
           let printSongCounter = 1;
          return setlistItems.filter(i => i.type === 'song').map((item, idx) => {
            const cancion = canciones.find(c => c.id === item.value);
            if (!cancion) return null;

            let offset = 0;
            const cantanteAsignado = getEventSingerForSong(evento, cancion.id);
            const tonoBase = getSongBaseKey(cancion);
            const tonoFinal = getSingerTone(cancion, cantanteAsignado) || tonoBase;
            const corosAsignados = getEventChoirsForSong(evento, cancion.id);
            if (tonoFinal && tonoFinal !== tonoBase) {
              offset = calcularOffset(tonoBase, tonoFinal);
            }

            const seccionesParsed = parsearCancion(cancion.letraRaw);
            const currCount = printSongCounter++;

            return (
              <div key={idx} className="break-after-page mb-12">
                <div className="mb-6 pb-2 border-b-2 border-black flex justify-between items-end">
                  <div>
                    <h2 className="text-4xl font-black uppercase tracking-tight leading-none mb-2">{currCount}. {cancion.titulo}</h2>
                    <p className="text-lg font-bold text-gray-600 uppercase tracking-widest">{cancion.artista}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-3xl font-black border-4 border-black px-3 py-1 rounded-xl inline-block mb-1">{traducirAcorde(tonoFinal || 'C', formatoAcordes)}</span>
                    <p className="text-sm font-bold text-gray-500 uppercase tracking-widest">{cancion.bpm} BPM {cantanteAsignado ? `- Voz: ${cantanteAsignado.split(' ')[0]}` : ''}</p>
                    {corosAsignados.length > 0 && <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mt-1">Coros: {corosAsignados.map(n => n.split(' ')[0]).join(', ')}</p>}
                  </div>
                </div>
                <div className="columns-2 gap-12 text-sm font-medium">
                  {seccionesParsed.map((seccion, sIdx) => (
                    <div key={sIdx} className="break-inside-avoid mb-6">
                      <span className="font-bold text-black border-2 border-black px-2 py-0.5 rounded-lg text-xs uppercase tracking-wider inline-block mb-3">{seccion.titulo}</span>
                      {seccion.lineas.map((linea, lIdx) => (
                        <div key={lIdx} className="flex flex-wrap items-end gap-x-1.5 gap-y-4 mt-2 leading-tight">
                          {linea.map((palabra, pIdx) => (
                            <div key={pIdx} className="flex items-end whitespace-nowrap">
                              {palabra.map((silaba, sIdx) => (
                                <div key={sIdx} className="flex flex-col justify-end items-start">
                                  <span className="font-black text-black text-[1.1em] min-h-[1.25rem] flex items-end mb-0.5">{silaba.acorde ? traducirAcorde(transponerNota(silaba.acorde, offset), formatoAcordes) : ""}</span>
                                  <span>{silaba.texto}</span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          });
        })()}
      </div>
    </div>

  {/* Modal Confirmar Eliminación de Comentario */}
  {commentToDelete && (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4 animate-in fade-in print:hidden">
      <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl shadow-xl max-w-sm w-full mx-4 animate-in zoom-in-95 border border-zinc-200 dark:border-zinc-800">
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-2 flex items-center gap-2"><AlertCircle size={20} className="text-red-500"/> ¿Borrar aviso?</h3>
        <p className="text-zinc-500 text-sm mb-6">¿Estás seguro de que quieres eliminar este comentario del muro?</p>
        <div className="flex gap-3 justify-end">
              <button onClick={() => setCommentToDelete(null)} className="px-4 py-2.5 text-sm font-bold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl transition-colors">Cancelar</button>
              <button onClick={confirmDeleteComment} className="px-4 py-2.5 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors shadow-sm shadow-red-200">Sí, borrar</button>
        </div>
      </div>
    </div>
  )}

  {/* Modal de RSVP Automático si el usuario está pendiente */}
  {evento?.estadoAsistencia?.[user?.uid] === 'pendiente' && !evento?.completado && evento?.estado !== 'cancelado' && (
    <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in print:hidden">
      <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl shadow-2xl max-w-md w-full mx-4 animate-in zoom-in-95 text-center border border-zinc-200 dark:border-zinc-800">
        <div className="w-16 h-16 bg-amber-100 text-amber-500 rounded-full flex items-center justify-center mx-auto mb-4"><AlertCircle size={32}/></div>
         <h3 className="text-2xl font-black text-zinc-900 dark:text-white mb-2">Has sido convocado</h3>
        <p className="text-zinc-500 text-sm mb-8 font-medium">Fuiste agregado al equipo para este evento. Por favor, confirma tu asistencia para que el líder sepa que cuenta contigo.</p>
        
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => responderRSVP('confirmado')}
            disabled={isSubmittingRSVP}
            className="w-full min-h-[48px] py-3.5 bg-green-500 hover:bg-green-600 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 transition-colors active:scale-95 shadow-md shadow-green-200 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isSubmittingRSVP ? <Clock className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}
            {isSubmittingRSVP ? 'Guardando respuesta...' : 'Sí, confirmo asistencia'}
          </button>
          <button
            type="button"
            onClick={() => responderRSVP('rechazado')}
            disabled={isSubmittingRSVP}
            className="w-full min-h-[48px] py-3.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 text-zinc-600 dark:text-zinc-300 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isSubmittingRSVP ? <Clock className="animate-spin" size={18} /> : <XCircle size={18} />}
            {isSubmittingRSVP ? 'Guardando respuesta...' : 'No podré asistir'}
          </button>
        </div>
      </div>
    </div>
  )}

  {/* ESTUDIO DE ENSAYO (MODAL A PANTALLA COMPLETA - Extraído al nivel raíz) */}
  {showEnsayoPlayer && playlist.length > 0 && currentEnsayoSong && (
    <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-white lg:flex-row animate-in fade-in print:hidden">
      
      {/* BARRA LATERAL (Setlist) */}
      <div className="z-20 flex w-full max-h-[34dvh] shrink-0 flex-col border-b border-zinc-200 bg-white/95 shadow-[20px_0_50px_rgba(0,0,0,0.16)] dark:border-zinc-800 dark:bg-zinc-950/95 lg:h-full lg:max-h-none lg:w-80 lg:border-b-0 lg:border-r dark:shadow-[20px_0_50px_rgba(0,0,0,0.45)]">
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950 md:p-5">
          <h3 className="flex items-center gap-2 text-base font-black tracking-tight text-emerald-700 dark:text-emerald-300 md:text-lg"><ListMusic size={20}/> Estudio de Ensayo</h3>
          <button onClick={() => { stopEnsayoAll(); setShowEnsayoPlayer(false); }} className="rounded-full p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white active:scale-95"><X size={20}/></button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2 [&::-webkit-scrollbar]:hidden">
          {playlist.map((song, idx) => (
            <button 
              key={idx}
              onClick={() => setCurrentTrackIdx(idx)}
              className={`w-full text-left p-3 rounded-2xl transition-all border flex items-center gap-3 ${currentTrackIdx === idx ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-800 shadow-sm dark:border-emerald-400/50 dark:bg-emerald-500/16 dark:text-emerald-100' : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/5 dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white'}`}
            >
              <span className={`w-6 rounded-lg py-1 text-center text-xs font-black ${currentTrackIdx === idx ? 'bg-emerald-500 text-white dark:bg-emerald-400 dark:text-zinc-950' : 'bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-500'}`}>{idx + 1}</span>
              <div className="flex-1 truncate">
                <p className="font-black text-sm truncate leading-tight">{song.titulo}</p>
                <p className="text-[10px] uppercase tracking-wider opacity-70 mt-0.5 truncate">{song.artista}</p>
              </div>
              {currentTrackIdx === idx && ensayoIsPlaying && <PlayCircle size={16} className="text-emerald-500 shrink-0 animate-pulse" />}
            </button>
          ))}
        </div>
      </div>

      {/* ÁREA PRINCIPAL DERECHA */}
      <div className="relative flex min-h-0 flex-1 flex-col bg-[radial-gradient(circle_at_50%_0%,rgba(16,185,129,0.09),transparent_34%),#fafafa] dark:bg-[radial-gradient(circle_at_50%_0%,rgba(16,185,129,0.12),transparent_34%),#09090b]">
        
        {/* Cabecera de la cancion */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-zinc-200 bg-white/82 p-3 backdrop-blur-sm dark:border-zinc-800/90 dark:bg-zinc-950/72 md:px-8 md:py-5">
           <div className="min-w-0">
              <h2 className="truncate text-xl font-black tracking-tight text-zinc-950 dark:text-white md:text-3xl xl:text-4xl">{currentEnsayoSong.titulo}</h2>
              <p className="mt-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 md:text-sm">{currentEnsayoSong.artista} ? {currentEnsayoSong.bpm} BPM</p>
           </div>
           <div className="text-right">
              <span className="text-xl md:text-2xl font-black text-yellow-200 bg-yellow-400/10 border border-yellow-300/25 px-4 py-2 rounded-2xl inline-block shadow-sm">
                {traducirAcorde(ensayoVistaActual || 'C', ensayoChordFormat, ensayoAccidentalPreference)}
              </span>
              {cantanteAsignadoEnsayo && <p className="text-[10px] text-emerald-300 font-black uppercase tracking-widest mt-1">Canta: {cantanteAsignadoEnsayo}</p>}
           </div>
        </div>

        <div className="shrink-0 border-b border-zinc-200 bg-white/90 px-3 py-2 dark:border-zinc-800/80 dark:bg-[#09090b] md:px-8">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                Original: {traducirAcorde(ensayoTonoFinal || ensayoBaseKey, ensayoChordFormat, ensayoAccidentalPreference)}
              </span>
              <span className="rounded-full border border-yellow-300/25 bg-yellow-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-yellow-200">
                Vista actual: {traducirAcorde(ensayoVistaActual || 'C', ensayoChordFormat, ensayoAccidentalPreference)}
              </span>
              <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wide ${ensayoLocalTranspose === 0 ? 'border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-500' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-300'}`}>
                {ensayoLocalTranspose > 0 ? `+${ensayoLocalTranspose}` : ensayoLocalTranspose}
              </span>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 xl:pb-0 [&::-webkit-scrollbar]:hidden">
              <div className="flex shrink-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <button type="button" onClick={() => setEnsayoFontScale(prev => Math.max(0.8, Number((prev - 0.08).toFixed(2))))} className="px-3 py-2 text-xs font-black text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">A-</button>
                <button type="button" onClick={() => setEnsayoFontScale(1)} className="border-x border-zinc-200 px-3 py-2 text-xs font-black text-zinc-500 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800">Reset</button>
                <button type="button" onClick={() => setEnsayoFontScale(prev => Math.min(1.45, Number((prev + 0.08).toFixed(2))))} className="px-3 py-2 text-xs font-black text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">A+</button>
              </div>

              <button type="button" onClick={() => setEnsayoShowChords(prev => !prev)} className={`shrink-0 rounded-2xl border px-3 py-2 text-xs font-black uppercase ${ensayoShowChords ? 'border-blue-500/35 bg-blue-500/10 text-blue-700 dark:border-blue-400/35 dark:text-blue-200' : 'border-zinc-200 bg-white text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-500'}`}>
                {ensayoShowChords ? 'Ocultar acordes' : 'Mostrar acordes'}
              </button>

              <button type="button" onClick={() => setEnsayoChordFormat(prev => prev === 'american' ? 'latin' : 'american')} className="shrink-0 rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-xs font-black uppercase text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                {ensayoChordFormat === 'american' ? 'Americano' : 'Latino'}
              </button>

              <button type="button" onClick={() => setEnsayoAccidentalPreference(prev => prev === 'sharps' ? 'flats' : 'sharps')} className="shrink-0 rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-xs font-black uppercase text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                {ensayoAccidentalPreference === 'sharps' ? '# sostenidos' : 'b bemoles'}
              </button>

              <div className="flex shrink-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <button type="button" onClick={() => setEnsayoLocalTranspose(prev => Math.max(-11, prev - 1))} className="px-3 py-2 text-xs font-black text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">- tono</button>
                <button type="button" onClick={() => setEnsayoLocalTranspose(0)} className="border-x border-zinc-200 px-3 py-2 text-xs font-black text-zinc-500 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800">Tono original</button>
                <button type="button" onClick={() => setEnsayoLocalTranspose(prev => Math.min(11, prev + 1))} className="px-3 py-2 text-xs font-black text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">+ tono</button>
              </div>
            </div>
          </div>
        </div>

        {/* Letras y Acordes Transpuestos */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5 md:px-8 md:py-8 xl:px-12 [&::-webkit-scrollbar]:hidden">
           <div className="max-w-6xl mx-auto pb-10">
              {ensayoSeccionesParsed.length === 0 ? (
                <p className="rounded-2xl border-2 border-dashed border-zinc-300 py-20 text-center font-medium text-zinc-500 dark:border-zinc-800 dark:text-zinc-600">No hay letra registrada para esta cancion.</p>
              ) : (
                ensayoSeccionesParsed.map((seccion, sIdx) => (
                  <div key={sIdx} className="mb-8 break-inside-avoid rounded-3xl border border-zinc-200 bg-white/82 px-3 py-4 shadow-sm dark:border-white/5 dark:bg-black/14 md:mb-10 md:px-6 md:py-6">
                    <span className="mb-4 inline-block rounded-2xl border border-blue-500/25 bg-blue-500/10 px-4 py-2 text-[11px] font-black uppercase tracking-widest text-blue-700 shadow-sm dark:border-blue-400/25 dark:bg-blue-500/12 dark:text-blue-200 md:text-sm">
                      {seccion.titulo}
                    </span>
                    {seccion.lineas.map((linea, lIdx) => (
                      <div key={lIdx} className="flex flex-wrap items-end gap-x-2 md:gap-x-3 gap-y-5 md:gap-y-7 mt-3 md:mt-4 font-medium leading-tight">
                        {linea.map((palabra, pIdx) => (
                          <div key={pIdx} className="flex items-end whitespace-nowrap">
                            {palabra.map((silaba, silIdx) => (
                              <div key={silIdx} className="flex flex-col justify-end items-start">
                                {ensayoShowChords && (
                                  <span
                                    className="mb-1 flex min-h-[1.4rem] items-end text-base font-black leading-none text-amber-600 dark:text-yellow-300 md:min-h-[1.85rem] md:text-xl xl:text-2xl"
                                    style={{ fontSize: `calc(1em * ${ensayoFontScale})` }}
                                  >
                                    {silaba.acorde ? traducirAcorde(transponerNota(silaba.acorde, ensayoEffectiveOffset), ensayoChordFormat, ensayoAccidentalPreference) : ""}
                                  </span>
                                )}
                                <span
                                  className="text-[1.35rem] font-black leading-[0.96] text-zinc-950 dark:text-zinc-50 md:text-[1.8rem] xl:text-[2.15rem]"
                                  style={{ fontSize: `calc(1em * ${ensayoFontScale})` }}
                                >
                                  {silaba.texto}
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ))
              )}
           </div>
        </div>

        {/* Reproductor / Mezcladora Inferior */}
        <div className="z-10 shrink-0 border-t border-zinc-200 bg-white/96 p-2 shadow-[0_-20px_50px_rgba(0,0,0,0.10)] dark:border-zinc-800 dark:bg-zinc-950/96 dark:shadow-[0_-20px_50px_rgba(0,0,0,0.45)] md:p-4">
           {!hasEnsayoAudio ? (
             <div className="mx-auto flex w-fit items-center justify-center gap-2 rounded-full border border-zinc-200 bg-zinc-100 px-4 py-2 text-center text-[11px] font-black uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70"><Music size={13} /> Sin pista ni secuencias</div>
           ) : (
             <div className="flex flex-col gap-5 max-w-5xl mx-auto">
                {/* Controles Principales */}
                <div className="flex items-center gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-2 pl-3 pr-4 shadow-inner dark:border-zinc-800 dark:bg-zinc-950">
                   <button onClick={() => currentTrackIdx > 0 && setCurrentTrackIdx(p=>p-1)} disabled={currentTrackIdx === 0} className="shrink-0 text-zinc-500 transition-colors hover:text-zinc-950 disabled:opacity-30 dark:text-zinc-400 dark:hover:text-white active:scale-95"><SkipBack size={24} fill="currentColor" /></button>
                   <button onClick={toggleEnsayoPlay} className="w-14 h-14 flex items-center justify-center bg-emerald-500 hover:bg-emerald-400 text-black rounded-full transition-transform active:scale-95 shadow-lg shrink-0">
                     {ensayoIsPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
                   </button>
                   <button onClick={() => currentTrackIdx < playlist.length - 1 && setCurrentTrackIdx(p=>p+1)} disabled={currentTrackIdx === playlist.length - 1} className="shrink-0 text-zinc-500 transition-colors hover:text-zinc-950 disabled:opacity-30 dark:text-zinc-400 dark:hover:text-white active:scale-95"><SkipForward size={24} fill="currentColor" /></button>
                   
                   <div className="ml-2 flex flex-1 items-center gap-3 border-l border-zinc-200 pl-4 dark:border-zinc-800">
                     <span className="text-[10px] md:text-xs font-mono font-bold text-emerald-500 w-10 text-right shrink-0">{formatTime(ensayoProgress)}</span>
                     <input type="range" min="0" max={ensayoDuration || 100} value={ensayoProgress} onChange={handleEnsayoSeek} className="flex-1 h-2 cursor-pointer appearance-none rounded-full bg-zinc-200 shadow-inner transition-all dark:bg-zinc-800 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-emerald-500 hover:[&::-webkit-slider-thumb]:bg-emerald-400" />
                     <span className="text-[10px] md:text-xs font-mono font-bold text-zinc-500 w-10 shrink-0">{formatTime(ensayoDuration)}</span>
                   </div>
                </div>

                {/* Canales (Stems) o Audio Simple */}
                {isEnsayoMulti ? (
                   <div className="flex gap-3 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden snap-x">
                     {currentEnsayoSong.multitracks.map((track, idx) => (
                       <div key={track.id} className="flex min-w-[220px] snap-start items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
                         <button onClick={() => toggleEnsayoMute(track.id)} className={`flex h-10 w-10 items-center justify-center rounded-xl text-xs font-black shadow-inner transition-colors ${ensayoMutes[track.id] ? 'bg-red-500 text-white shadow-[0_0_10px_rgba(239,68,68,0.5)]' : 'bg-zinc-200 text-zinc-500 hover:bg-zinc-300 hover:text-zinc-950 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-white'}`}>M</button>
                         <div className="flex-1">
                           <p className="mb-2 truncate text-[11px] font-bold text-zinc-900 dark:text-white">{track.nombre}</p>
                           <div className="flex items-center gap-2">
                             <Volume2 size={12} className="text-zinc-600"/>
                             <input type="range" min="0" max="1" step="0.01" value={ensayoVolumes[track.id] ?? 1} onChange={(e) => handleEnsayoVolume(track.id, parseFloat(e.target.value))} className="flex-1 h-1.5 cursor-pointer appearance-none rounded-full bg-zinc-200 dark:bg-zinc-800 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-zinc-500 dark:[&::-webkit-slider-thumb]:bg-zinc-300" />
                           </div>
                         </div>
                         <audio
                           ref={el => ensayoAudioRefs.current[track.id] = el}
                           src={track.url}
                           onTimeUpdate={idx === 0 ? (e) => setEnsayoProgress(e.target.currentTime) : null}
                           onLoadedMetadata={idx === 0 ? (e) => setEnsayoDuration(e.target.duration) : null}
                           onEnded={idx === 0 ? () => { if (currentTrackIdx < playlist.length - 1) setCurrentTrackIdx(p=>p+1); else stopEnsayoAll(); } : null}
                           className="hidden"
                         />
                       </div>
                     ))}
                   </div>
                ) : (
                   <audio
                     ref={ensayoAudioRef}
                     src={currentEnsayoSong.audioUrl}
                     onTimeUpdate={(e) => setEnsayoProgress(e.target.currentTime)}
                     onLoadedMetadata={(e) => setEnsayoDuration(e.target.duration)}
                     onEnded={() => { if (currentTrackIdx < playlist.length - 1) setCurrentTrackIdx(p=>p+1); else stopEnsayoAll(); }}
                     className="hidden"
                   />
                )}
             </div>
           )}
        </div>
      </div>
    </div>
  )}
    </>
  );
};
export default SetlistViewer;

