import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { doc, getDoc, updateDoc, collection, onSnapshot, addDoc } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db } from '../../config/firebase';
import { Save, ArrowLeft, Edit3, AlertCircle, X, Scissors, Wand2, Sparkles, Lock } from 'lucide-react';
import { detectarTonoDesdeAcordes } from '../../utils/musicCore';
import { uploadToCloudinary } from '../../utils/cloudinaryUpload';
import { getSectionKey, isSongSectionTitle, parsearCancion } from '../../utils/songParser';
import { MEDIA_LIBRARY_COLLECTION, MEDIA_PROVIDERS, createMediaReference, detectMediaProvider, detectMediaTypeFromUrl } from '../../utils/mediaLibrary';
import { calculateMediaUsageFields, createOrReuseMediaLibraryResource } from '../../utils/mediaLibraryFirestoreSync';
import { getSongQualityBadges } from '../../utils/songQuality';
import { parseSingerTones } from '../../utils/songAssignments';
import SongMetadataForm from './SongMetadataForm';
import SongResourcesPanel from './SongResourcesPanel';
import LyricFormattingDraftEditor from './LyricFormattingDraftEditor';
import SingerToneModal from './SingerToneModal';
import KadoshStudio from './studio/KadoshStudio';
import { useFeedback } from '../ui/FeedbackProvider';
import { updateSongContent, updateSongMetadata } from '../../utils/songFunctions';
import { normalizeProjectionStyle } from '../../utils/projectionStyle';
import { classifyLyricFormattingSidecar, computeFormattingHash, computeLyricsHash, stableSerializeFormatting, validateV21SavePayloadSize } from '../../utils/lyricFormattingPersistence';
import { createV21RequestId, describeV21CallableError, saveLyricFormattingV21, saveLyricsAndFormattingV21, useV21Capability } from '../../utils/v21CallableClient';
import { canAccessMusicAI } from '../../utils/rolePermissions';
import { hasPermission, isOwnerUser, PERMISSIONS } from '../../utils/permissions';
import { isLegacyContractError, saveSongOwnerLegacyFallback } from '../../utils/ownerTransactionalSave';

const ETIQUETAS_DISPONIBLES = ['Júbilo', 'Adoración', 'Acústico', 'Navidad', 'Ministración', 'Especial'];
const INSTRUMENTOS_RECURSOS = ['General', 'Voz Principal', 'Coros', 'Batería', 'Piano', 'Bajo', 'Guitarra Acústica', 'Guitarra Eléctrica', 'Percusión'];
const TONOS_DISPONIBLES = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const CUE_PRESETS = ['Subida', 'Entra batería', 'Solo voces', 'Todos juntos', 'Corte', 'Baja dinámica', 'Repetir coro', 'Final suave'];

const normalizeKey = (value, fallback = 'C') => {
  const clean = String(value || '').trim();
  const match = TONOS_DISPONIBLES.find(t => t.toLowerCase() === clean.toLowerCase());
  return match || clean || fallback;
};

const getEditableSongContent = (song = {}) => {
  if (typeof song.letraRaw === 'string') return song.letraRaw;
  return [song.letra, song.lyrics, song.contenido]
    .find((value) => typeof value === 'string') || '';
};


const isSectionTitle = (value) => isSongSectionTitle(value);

const limpiarTextoCancion = (value) => String(value || '')
  .replace(/\r\n?/g, '\n')
  .replace(/[“”]/g, '"')
  .replace(/[’]/g, "'")
  .replace(/\u00a0/g, ' ')
  .replace(/[ \t]+$/gm, '')
  .replace(/[ \t]{2,}/g, ' ')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

const detectarSeccionesTexto = (value) => {
  const lines = String(value || '').split(/\r?\n/);
  let hasSection = false;
  const processed = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) {
      hasSection = true;
      return line;
    }

    const bracketMatch = trimmed.match(/^\[(.*?)\]$/);
    if (bracketMatch && isSectionTitle(bracketMatch[1])) {
      hasSection = true;
      return `# ${bracketMatch[1].trim()}`;
    }

    if (!isSectionTitle(trimmed)) return line;
    hasSection = true;
    const title = trimmed.replace(/[:.-]\s*$/, '');
    return `# ${title}`;
  });

  return { text: processed.join('\n').trim(), hasSection };
};

const sortObjectKeys = (value) => {
  if (Array.isArray(value)) return value.map(sortObjectKeys);
  if (!value || typeof value !== 'object') return value;
  return Object.keys(value).sort().reduce((acc, key) => {
    acc[key] = sortObjectKeys(value[key]);
    return acc;
  }, {});
};

const normalizeEditableSongState = (state = {}) => ({
  titulo: String(state.titulo || '').trim(),
  artista: String(state.artista || '').trim(),
  bpm: Number(state.bpm) || 0,
  tonoOriginal: normalizeKey(state.tonoOriginal || state.tono || ''),
  etiquetas: Array.isArray(state.etiquetas) ? [...state.etiquetas] : [],
  recursos: sortObjectKeys(Array.isArray(state.recursos) ? state.recursos : []),
  multitracks: sortObjectKeys(Array.isArray(state.multitracks) ? state.multitracks : []),
  sectionMedia: sortObjectKeys(state.sectionMedia && typeof state.sectionMedia === 'object' ? state.sectionMedia : {}),
  tonosCantantes: sortObjectKeys(state.tonosCantantes && typeof state.tonosCantantes === 'object' ? state.tonosCantantes : {}),
  letraRaw: String(state.letraRaw || ''),
  audioUrl: String(state.audioUrl || ''),
  audioFile: state.audioFile ? {
    name: state.audioFile.name || '',
    size: state.audioFile.size || 0,
    type: state.audioFile.type || ''
  } : null,
  youtubeUrl: String(state.youtubeUrl || ''),
  fondoUrl: String(state.fondoUrl || ''),
  fondoMediaId: String(state.fondoMediaId || ''),
  projectionStyle: normalizeProjectionStyle(state.projectionStyle)
});

const stringifySongState = (state) => JSON.stringify(normalizeEditableSongState(state));

const editableStateFromServerSong = (song = {}) => ({
  ...song,
  tonoOriginal: song.tonoOriginal || '',
  tonosCantantes: parseSingerTones(song.tonosPorCantante || song.tonosAlternativos || ''),
  letraRaw: getEditableSongContent(song),
  audioFile: null,
  projectionStyle: normalizeProjectionStyle(song.projectionStyle),
});

const EditSong = ({ user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = location.state?.returnTo || '/canciones';
  const { confirm: askConfirm, notify } = useFeedback();
  const v21Capability = useV21Capability();

  const [titulo, setTitulo] = useState('');
  const [artista, setArtista] = useState('');
  const [bpm, setBpm] = useState('');
  const [tono, setTono] = useState('');
  const [etiquetas, setEtiquetas] = useState([]);
  const [recursos, setRecursos] = useState([]); // [{id, titulo, tipo: 'youtube'|'link'|'pdf', url, instrumento}]
  const [nuevoRecurso, setNuevoRecurso] = useState({ titulo: '', url: '', tipo: 'youtube', instrumento: 'General' });
  const [sectionMedia, setSectionMedia] = useState({});
  const [sectionMediaDrafts, setSectionMediaDrafts] = useState({});
  const [multitracks, setMultitracks] = useState([]); // [{id, nombre, url, fileName}]
  const [nombreStem, setNombreStem] = useState('Click');
  const [stemsNuevosCount, setStemsNuevosCount] = useState(0);
  const [customStemName, setCustomStemName] = useState(''); // Nuevo estado para nombre personalizado
  const [cantantesDisponibles, setCantantesDisponibles] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [tonosCantantes, setTonosCantantes] = useState({});
  const [letraRaw, setLetraRaw] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioFile, setAudioFile] = useState(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [fondoUrl, setFondoUrl] = useState('');
  const [fondoMediaId, setFondoMediaId] = useState('');
  const [projectionStyle, setProjectionStyle] = useState(() => normalizeProjectionStyle());
  const [lyricFormattingDraft, setLyricFormattingDraft] = useState(null);
  const [confirmedLyricFormatting, setConfirmedLyricFormatting] = useState(null);
  const [confirmedSongSnapshot, setConfirmedSongSnapshot] = useState(null);
  const [confirmedFormattingSnapshot, setConfirmedFormattingSnapshot] = useState(() => stableSerializeFormatting(null));
  const [lyricFormattingStatus, setLyricFormattingStatus] = useState('absent');
  const [formatSaveState, setFormatSaveState] = useState({ status: 'idle', message: '' });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const [showSingerModal, setShowSingerModal] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [isSavingAndExiting, setIsSavingAndExiting] = useState(false);
  const [editorMode, setEditorMode] = useState('studio'); // 'studio' | 'classic'


  const audioRef = useRef(null);
  const initialSongStateRef = useRef(null);
  const initialServerSongRef = useRef(null);
  const pendingMediaUsageRef = useRef([]);
  const formattingRequestRef = useRef(null);
  const saveInFlightRef = useRef(false);
  const editRevisionRef = useRef(0);
  const lastEditableSnapshotRef = useRef(null);
  const lyricFormattingDraftRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(true);

  const formatoAcordes = user?.preferencias?.formatoAcordes || 'american';
  const notacion = user?.preferencias?.notacion || 'sharps';
  const detectedKey = useMemo(() => detectarTonoDesdeAcordes(letraRaw), [letraRaw]);
  const parsedSections = useMemo(() => parsearCancion(letraRaw), [letraRaw]);
  const currentEditableState = useMemo(() => ({
    titulo,
    artista,
    bpm,
    tonoOriginal: tono,
    etiquetas,
    recursos,
    multitracks,
    sectionMedia,
    tonosCantantes,
    letraRaw,
    audioUrl,
    audioFile,
    youtubeUrl,
    fondoUrl,
    fondoMediaId,
    projectionStyle
  }), [titulo, artista, bpm, tono, etiquetas, recursos, multitracks, sectionMedia, tonosCantantes, letraRaw, audioUrl, audioFile, youtubeUrl, fondoUrl, fondoMediaId, projectionStyle]);
  const currentEditableSnapshot = useMemo(() => stringifySongState(currentEditableState), [currentEditableState]);
  const songFieldsDirty = Boolean(confirmedSongSnapshot && confirmedSongSnapshot !== currentEditableSnapshot);
  const formattingDirty = ['absent', 'valid'].includes(lyricFormattingStatus)
    && stableSerializeFormatting(lyricFormattingDraft) !== confirmedFormattingSnapshot;
  const isDirty = songFieldsDirty || formattingDirty;
  const showToast = (message, type = 'error') => notify(message, { type });
  const handleFormattingDraftChange = useCallback((next) => {
    if (stableSerializeFormatting(next) === stableSerializeFormatting(lyricFormattingDraftRef.current)) return;
    lyricFormattingDraftRef.current = next;
    editRevisionRef.current += 1;
    setLyricFormattingDraft(next);
    setFormatSaveState((current) => current.status === 'saving' ? current : (
      stableSerializeFormatting(next) === confirmedFormattingSnapshot
        ? { status: 'idle', message: '' }
        : { status: 'dirty', message: 'Cambios de formato sin guardar.' }
    ));
  }, [confirmedFormattingSnapshot]);

  useEffect(() => {
    if (lastEditableSnapshotRef.current === null) {
      lastEditableSnapshotRef.current = currentEditableSnapshot;
      return;
    }
    if (lastEditableSnapshotRef.current !== currentEditableSnapshot) {
      lastEditableSnapshotRef.current = currentEditableSnapshot;
      editRevisionRef.current += 1;
    }
  }, [currentEditableSnapshot]);

  const commitConfirmedPatch = (patch) => {
    const confirmed = { ...(initialServerSongRef.current || {}), ...patch };
    initialServerSongRef.current = confirmed;
    initialSongStateRef.current = stringifySongState(editableStateFromServerSong(confirmed));
    setConfirmedSongSnapshot(initialSongStateRef.current);
    setConfirmedFormattingSnapshot(stableSerializeFormatting(confirmed.lyricFormatting ?? null));
  };

  const requestIdFor = (kind, payload) => {
    const fingerprint = stableSerializeFormatting({ kind, ...payload });
    if (formattingRequestRef.current?.fingerprint === fingerprint) return formattingRequestRef.current.requestId;
    const requestId = createV21RequestId(kind);
    formattingRequestRef.current = { fingerprint, requestId };
    return requestId;
  };

  // Cargar cantantes desde el equipo
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'usuarios'), (snap) => {
      const users = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setTeamMembers(users);
      const singers = users.filter(u => u.instrumentos?.includes('Voz Principal') || u.instrumentos?.includes('Coros'));
      setCantantesDisponibles(singers.map(s => s.nombre || s.displayName || s.email));
    });
    return () => unsub();
  }, []);

  // Cargar los datos de la cancion al abrir la pantalla
  useEffect(() => {
    let active = true;
    let redirectTimer = null;
    const fetchSong = async () => {
      try {
        const docRef = doc(db, 'canciones', id);
        const docSnap = await getDoc(docRef);
        if (!active) return;
        if (docSnap.exists()) {
          const data = docSnap.data();
          const editableContent = getEditableSongContent(data);
          const formatting = classifyLyricFormattingSidecar(data.lyricFormatting, { lyricsRaw: editableContent });
          initialServerSongRef.current = { ...data, letraRaw: editableContent };
          setLyricFormattingStatus(formatting.status);
          setLyricFormattingDraft(formatting.status === 'valid' ? formatting.value : null);
          lyricFormattingDraftRef.current = formatting.status === 'valid' ? formatting.value : null;
          setConfirmedLyricFormatting(formatting.status === 'valid' ? formatting.value : null);
          setConfirmedFormattingSnapshot(stableSerializeFormatting(data.lyricFormatting ?? null));
          setFormatSaveState({ status: 'idle', message: '' });
          formattingRequestRef.current = null;
          setTitulo(data.titulo || '');
          setArtista(data.artista || '');
          setBpm(data.bpm || '');
          setTono(data.tonoOriginal || '');
          setEtiquetas(data.etiquetas || []);
          setMultitracks(data.multitracks || []);
          setRecursos(data.recursos || []);
          setSectionMedia(data.sectionMedia || {});
          pendingMediaUsageRef.current = [];
          setLetraRaw(editableContent);
          setAudioUrl(data.audioUrl || '');
          setYoutubeUrl(data.youtubeUrl || '');
          setFondoUrl(data.fondoUrl || '');
          setFondoMediaId(data.fondoMediaId || '');
          setProjectionStyle(normalizeProjectionStyle(data.projectionStyle));

          if (data.tonosAlternativos || data.tonosPorCantante) {
            const parsed = parseSingerTones(data.tonosPorCantante || data.tonosAlternativos);
            setTonosCantantes(parsed);
            initialSongStateRef.current = stringifySongState({
              titulo: data.titulo || '',
              artista: data.artista || '',
              bpm: data.bpm || '',
              tonoOriginal: data.tonoOriginal || '',
              etiquetas: data.etiquetas || [],
              multitracks: data.multitracks || [],
              recursos: data.recursos || [],
              sectionMedia: data.sectionMedia || {},
              tonosCantantes: parsed,
              letraRaw: editableContent,
              audioUrl: data.audioUrl || '',
              audioFile: null,
              youtubeUrl: data.youtubeUrl || '',
              fondoUrl: data.fondoUrl || '',
              fondoMediaId: data.fondoMediaId || '',
              projectionStyle: normalizeProjectionStyle(data.projectionStyle)
            });
            setConfirmedSongSnapshot(initialSongStateRef.current);
          } else {
            initialSongStateRef.current = stringifySongState({
              titulo: data.titulo || '',
              artista: data.artista || '',
              bpm: data.bpm || '',
              tonoOriginal: data.tonoOriginal || '',
              etiquetas: data.etiquetas || [],
              multitracks: data.multitracks || [],
              recursos: data.recursos || [],
              sectionMedia: data.sectionMedia || {},
              tonosCantantes: {},
              letraRaw: editableContent,
              audioUrl: data.audioUrl || '',
              audioFile: null,
              youtubeUrl: data.youtubeUrl || '',
              fondoUrl: data.fondoUrl || '',
              fondoMediaId: data.fondoMediaId || '',
              projectionStyle: normalizeProjectionStyle(data.projectionStyle)
            });
            setConfirmedSongSnapshot(initialSongStateRef.current);
          }
        } else {
          notify("La cancion no existe", { type: 'error' });
          redirectTimer = setTimeout(() => navigate(returnTo), 1500);
        }
      } catch (error) {
        if (active) console.error("Error al cargar la cancion:", error);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    fetchSong();
    return () => {
      active = false;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [id, navigate, notify, returnTo]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const toggleAudio = () => {
    if (audioRef.current) {
      if (isPlaying) audioRef.current.pause();
      else audioRef.current.play();
      setIsPlaying(!isPlaying);
    }
  };
  const handleTimeUpdate = () => {
    if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
  };
  const handleSeek = (e) => {
    const time = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };
  const formatTime = (time) => {
    if (!time || isNaN(time)) return "00:00";
    const min = Math.floor(time / 60);
    const sec = Math.floor(time % 60);
    return `${min}:${sec < 10 ? '0' : ''}${sec}`;
  };

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (audioRef.current) audioRef.current.volume = newVolume;
    if (newVolume > 0 && isMuted) {
      setIsMuted(false);
      if (audioRef.current) audioRef.current.muted = false;
    }
  };

  const toggleMute = () => {
    const newMutedState = !isMuted;
    setIsMuted(newMutedState);
    if (audioRef.current) audioRef.current.muted = newMutedState;
  };

  const insertarEtiqueta = (etiqueta) => {
    setLetraRaw(prev => prev + (prev ? '\n\n' : '') + `# ${etiqueta}\n`);
  };

  const insertarIndicacion = (indicacion = 'Escribir indicación') => {
    setLetraRaw(prev => prev + (prev && !prev.endsWith('\n') ? '\n' : '') + `{cue: ${indicacion}}\n`);
  };

  const handleCleanFormat = async () => {
    const cleaned = limpiarTextoCancion(letraRaw);
    if (!cleaned) return;

    const hasHeavyCleanup = /\n{3,}|\u00a0|\r/.test(letraRaw);
    if (hasHeavyCleanup) {
      const shouldClean = await askConfirm({
        title: 'Limpiar formato',
        message: 'Esto limpiará espacios excesivos y caracteres pegados, manteniendo máximo una línea vacía entre bloques. ¿Continuar?',
        confirmLabel: 'Limpiar',
        cancelLabel: 'Cancelar',
      });
      if (!shouldClean) return;
    }

    setLetraRaw(cleaned);
    showToast('Formato limpiado. Revisa la letra antes de guardar.', 'success');
  };

  const handleDetectSections = () => {
    const result = detectarSeccionesTexto(letraRaw);
    if (!result.text) return;

    setLetraRaw(
      result.hasSection && !result.text.startsWith('#')
        ? `# Inicio\n${result.text}`
        : result.text
    );

    showToast(
      result.hasSection ? 'Secciones detectadas.' : 'No se encontraron secciones claras.',
      result.hasSection ? 'success' : 'info'
    );
  };

  const handleAddRecurso = () => {
    if (!nuevoRecurso.titulo || !nuevoRecurso.url) {
      showToast("Título y URL son obligatorios para el recurso.");
      return;
    }
    setRecursos([...recursos, { ...nuevoRecurso, id: Date.now().toString() }]);
    setNuevoRecurso({ titulo: '', url: '', tipo: 'youtube', instrumento: 'General' });
    
    // Notificación por Instrumento
    addDoc(collection(db, 'notificaciones'), {
      titulo: `Recurso de ${nuevoRecurso.instrumento || 'General'}`,
      mensaje: `Se añadió un nuevo recurso en la cancion "${titulo}".`,
      destinatarios: nuevoRecurso.instrumento === 'General' ? ['all'] : [nuevoRecurso.instrumento],
      emisorId: user?.uid,
      fechaCreacion: new Date().toISOString()
    }).catch(e => console.error(e));
  };

  const removeRecurso = (id) => {
    setRecursos(recursos.filter(r => r.id !== id));
  };

  const getSectionDraft = (sectionKey) => sectionMediaDrafts[sectionKey] || { title: '', type: 'link', url: '' };

  const updateSectionDraft = (sectionKey, updates) => {
    setSectionMediaDrafts(prev => ({
      ...prev,
      [sectionKey]: { ...getSectionDraft(sectionKey), ...updates }
    }));
  };

  const buildSectionMediaUsage = (sectionKey, sectionTitle) => ({
    songId: id,
    songTitle: titulo || 'Cancion sin titulo',
    location: 'section',
    sectionKey,
    sectionTitle: sectionTitle || sectionKey
  });

  const queueMediaLibraryUsage = (mediaResource, usage, action = 'add') => {
    const mediaId = mediaResource?.mediaId || mediaResource?.id;
    if (!mediaId || mediaResource?.source !== 'library') return;

    pendingMediaUsageRef.current = [
      ...pendingMediaUsageRef.current,
      {
        mediaResource: {
          ...mediaResource,
          id: mediaId,
          mediaId,
          source: 'library'
        },
        usage,
        action
      }
    ];
  };

  const updateMediaLibraryUsage = async (mediaResource, usage, action = 'add') => {
    const mediaId = mediaResource?.mediaId || mediaResource?.id;
    if (!mediaId || mediaResource?.source !== 'library') return;

    try {
      const mediaRef = doc(db, MEDIA_LIBRARY_COLLECTION, mediaId);
      const mediaSnap = await getDoc(mediaRef);
      if (!mediaSnap.exists()) {
        throw new Error(`media_not_found:${mediaId}`);
      }

      const data = mediaSnap.data() || {};
      const usageFields = calculateMediaUsageFields(data.usedBy, usage, action);

      await updateDoc(mediaRef, {
        ...usageFields,
        firstUsedAt: data.firstUsedAt || usageFields.firstUsedAt
      });
    } catch (error) {
      console.error('Error actualizando uso de mediaLibrary:', error);
      showToast('No se pudo actualizar el uso en Biblioteca Multimedia.');
      throw error;
    }
  };

  const createSectionMediaReference = (media, usageDelta = 0, existingId = null) => ({
    ...createMediaReference(media),
    id: existingId || `library_${media.mediaId || media.id || Date.now()}_${Date.now()}`,
    mediaId: media.mediaId || media.id || null,
    title: media.title || media.name || 'Recurso multimedia',
    source: 'library',
    usageCount: (Number.isFinite(media.usageCount) ? media.usageCount : 0) + usageDelta,
    usedBy: Array.isArray(media.usedBy) ? media.usedBy : [],
    createdAt: new Date().toISOString()
  });

  const createPendingSectionMediaReference = (resource, sectionTitle = '') => ({
    id: `pending_library_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    mediaId: null,
    title: resource.title || 'Recurso multimedia',
    name: resource.title || 'Recurso multimedia',
    type: resource.type || 'link',
    url: resource.url || '',
    thumbnailUrl: resource.thumbnailUrl || '',
    provider: resource.provider || detectMediaProvider(resource.url),
    source: 'pending-library',
    usageCount: 0,
    usedBy: [],
    sectionTitle,
    pendingLibraryResource: resource,
    createdAt: new Date().toISOString()
  });

  const resolvePendingSectionMediaForSave = async (currentSectionMedia = {}) => {
    const resolvedSectionMedia = {};
    const usageChanges = [];

    for (const [sectionKey, resources] of Object.entries(currentSectionMedia || {})) {
      resolvedSectionMedia[sectionKey] = [];

      for (const resource of (Array.isArray(resources) ? resources : [])) {
        if (resource?.source !== 'pending-library' || !resource.pendingLibraryResource) {
          resolvedSectionMedia[sectionKey].push(resource);
          continue;
        }

        const usage = buildSectionMediaUsage(sectionKey, resource.sectionTitle || sectionKey);
        const { media } = await createOrReuseMediaLibraryResource(resource.pendingLibraryResource, {
          firestore: db,
          now: Date.now(),
          userId: user?.uid || null
        });
        const resolvedResource = createSectionMediaReference({
          ...media,
          id: media.id,
          mediaId: media.mediaId || media.id
        }, 0, resource.id);

        resolvedSectionMedia[sectionKey].push(resolvedResource);
        usageChanges.push({
          mediaResource: { ...resolvedResource, id: resolvedResource.mediaId },
          usage,
          action: 'add'
        });
      }
    }

    return { resolvedSectionMedia, usageChanges };
  };

  const flushPendingMediaUsage = async (extraChanges = []) => {
    const changes = [...pendingMediaUsageRef.current, ...extraChanges];
    if (!changes.length) return;

    for (const change of changes) {
      await updateMediaLibraryUsage(change.mediaResource, change.usage, change.action);
    }

    pendingMediaUsageRef.current = [];
  };

  const handleSelectLibrarySectionMedia = async ({ sectionKey, sectionTitle, replaceResourceId = null, media }) => {
    if (!sectionKey || !media) return;

    const usage = buildSectionMediaUsage(sectionKey, sectionTitle);
    const nextResource = createSectionMediaReference(media, 1);
    const previousResource = replaceResourceId
      ? (sectionMedia[sectionKey] || []).find(resource => resource.id === replaceResourceId)
      : null;

    setSectionMedia(prev => ({
      ...prev,
      [sectionKey]: replaceResourceId
        ? (prev[sectionKey] || []).map(resource => resource.id === replaceResourceId ? nextResource : resource)
        : [...(prev[sectionKey] || []), nextResource]
    }));

    if (previousResource?.mediaId) {
      queueMediaLibraryUsage(previousResource, usage, 'remove');
    }
    queueMediaLibraryUsage({ ...nextResource, id: nextResource.mediaId }, usage, 'add');

    showToast('Recurso de Biblioteca asignado a la seccion.', 'success');
  };

  const addSectionMediaResource = async (sectionKey, sectionTitle = sectionKey) => {
    const draft = getSectionDraft(sectionKey);
    if (!draft.title || !draft.url) {
      showToast("Título y URL son obligatorios para el recurso de seccion.");
      return;
    }

    showToast("Preparando URL para Biblioteca...", "info");
    setIsSaving(true);
    try {
      const url = draft.url.trim();
      const mediaType = draft.type && draft.type !== 'link' ? draft.type : detectMediaTypeFromUrl(url);
      const resource = createPendingSectionMediaReference({
        title: draft.title.trim(),
        type: mediaType,
        url,
        thumbnailUrl: '',
        provider: detectMediaProvider(url),
        source: 'url',
        category: 'Secciones',
        metadata: {
          mimeType: null,
          thumbnail: null
        }
      }, sectionTitle);

      setSectionMedia(prev => ({
        ...prev,
        [sectionKey]: [...(prev[sectionKey] || []), resource]
      }));
      setSectionMediaDrafts(prev => ({ ...prev, [sectionKey]: { title: '', type: 'link', url: '' } }));
      showToast("URL preparada. Se guardará en Biblioteca al guardar la cancion.", "success");
    } catch (error) {
      console.error("Error agregando URL a mediaLibrary:", error);
      showToast("Error al agregar la URL a Biblioteca Multimedia.");
    } finally {
      setIsSaving(false);
    }
  };

  const uploadSectionMediaResource = async (sectionKey, file, sectionTitle = sectionKey) => {
    if (!file) return;
    const draft = getSectionDraft(sectionKey);
    const fileType = file.type?.startsWith('video/')
      ? 'video'
      : file.type?.startsWith('audio/')
        ? 'audio'
        : file.type === 'application/pdf'
          ? 'pdf'
          : file.type?.startsWith('image/')
            ? 'image'
            : 'link';

    showToast("Subiendo recurso de seccion...", "info");
    setIsSaving(true);
    try {
      const uploaded = await uploadToCloudinary(file, 'kadosh/section-media');
      const mediaTitle = (draft.title || file.name).trim();
      const resource = createPendingSectionMediaReference({
        title: mediaTitle,
        type: fileType,
        url: uploaded.url,
        thumbnailUrl: uploaded.thumbnailUrl || '',
        provider: MEDIA_PROVIDERS.CLOUDINARY,
        source: 'upload',
        folder: 'kadosh/section-media',
        category: 'Secciones',
        cloudinaryPublicId: uploaded.publicId,
        cloudinaryResourceType: uploaded.type,
        metadata: {
          size: uploaded.bytes || file.size || null,
          mimeType: file.type || null,
          width: uploaded.width || null,
          height: uploaded.height || null,
          duration: uploaded.duration || null,
          thumbnail: uploaded.thumbnailUrl || null
        }
      }, sectionTitle);

      setSectionMedia(prev => ({
        ...prev,
        [sectionKey]: [...(prev[sectionKey] || []), resource]
      }));
      setSectionMediaDrafts(prev => ({ ...prev, [sectionKey]: { title: '', type: 'link', url: '' } }));
      showToast("Recurso subido y preparado. Se guardará en Biblioteca al guardar la cancion.", "success");
    } catch (err) {
      console.error("Error subiendo recurso de seccion:", err);
      showToast("Error al subir el recurso de seccion.");
    } finally {
      setIsSaving(false);
    }
  };

  const updateSectionMediaResource = (sectionKey, resourceId, updates) => {
    setSectionMedia(prev => ({
      ...prev,
      [sectionKey]: (prev[sectionKey] || []).map(resource => (
        resource.id === resourceId ? { ...resource, ...updates } : resource
      ))
    }));
  };

  const removeSectionMediaResource = async (sectionKey, resourceId, sectionTitle = sectionKey) => {
    const resourceToRemove = (sectionMedia[sectionKey] || []).find(resource => resource.id === resourceId);
    setSectionMedia(prev => ({
      ...prev,
      [sectionKey]: (prev[sectionKey] || []).filter(resource => resource.id !== resourceId)
    }));

    if (resourceToRemove?.mediaId) {
      queueMediaLibraryUsage(resourceToRemove, buildSectionMediaUsage(sectionKey, sectionTitle), 'remove');
    }
  };

  const handleUploadPDF = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    showToast("Subiendo PDF...", "info");
    setIsSaving(true);
    try {
      const storage = getStorage();
      const pdfRef = ref(storage, `partituras/${Date.now()}_${file.name}`);
      await uploadBytes(pdfRef, file);
      const url = await getDownloadURL(pdfRef);
      setRecursos([...recursos, { id: Date.now().toString(), tipo: 'pdf', url, titulo: file.name, instrumento: 'General' }]);
      showToast("¡PDF adjuntado exitosamente!", "success");
      addDoc(collection(db, 'notificaciones'), {
        titulo: `Partitura PDF Añadida`,
        mensaje: `Se subió un PDF para la cancion "${titulo}".`,
        destinatarios: ['all'],
        emisorId: user?.uid,
        fechaCreacion: new Date().toISOString()
      }).catch(e => console.error(e));
    } catch (err) {
      console.error('Error al subir PDF:', err);
      showToast("Error al subir el PDF.");
    } finally {
      setIsSaving(false);
    }
  };

  // Subir Pista Individual (Stem)
  const handleUploadStem = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Determinar el nombre final de la pista
    const finalStemName = nombreStem === 'Otro' ? customStemName.trim() : nombreStem;
    if (!finalStemName || finalStemName === 'Otro') { 
      showToast("Por favor, ingresa un nombre para la pista.", "error");
      return;
    }
    showToast(`Subiendo pista: ${finalStemName}...`, "info");
    setIsSaving(true);
    try {
      const storage = getStorage();
      const stemRef = ref(storage, `multitracks/${Date.now()}_${file.name}`);
      await uploadBytes(stemRef, file); // Sube el archivo
      const url = await getDownloadURL(stemRef); // Obtiene la URL
      setMultitracks([...multitracks, { id: Date.now().toString(), nombre: finalStemName, url, fileName: file.name }]);
      setStemsNuevosCount(prev => prev + 1);
      showToast(`¡Pista de ${finalStemName} subida!`, "success");
      setCustomStemName(''); // Limpiar el nombre personalizado después de subir
      setNombreStem('Click'); // Restablecer a la opción predeterminada
    } catch (err) {
      console.error('Error al subir stem:', err);
      showToast("Error al subir la pista.");
    } finally {
      setIsSaving(false);
    }
  };

  const removeStem = (id) => {
    setMultitracks(multitracks.filter(m => m.id !== id));
  };

  const handleFondoUrlChange = (value) => {
    setFondoUrl(value);
    setFondoMediaId('');
  };

  const handleUploadFondo = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    showToast("Subiendo fondo de proyección...", "info");
    setIsSaving(true);
    try {
      const uploaded = await uploadToCloudinary(file, 'kadosh/song-backgrounds');
      const { media } = await createOrReuseMediaLibraryResource({
        title: file.name || (titulo ? `Fondo - ${titulo}` : 'Fondo de cancion'),
        type: uploaded.type || (file.type?.startsWith('video/') ? 'video' : 'image'),
        url: uploaded.url,
        thumbnailUrl: uploaded.thumbnailUrl || '',
        provider: MEDIA_PROVIDERS.CLOUDINARY,
        source: 'song_background',
        folder: 'kadosh/song-backgrounds',
        category: 'Fondos',
        cloudinaryPublicId: uploaded.publicId,
        cloudinaryResourceType: uploaded.type,
        metadata: {
          size: uploaded.bytes || file.size || null,
          mimeType: file.type || null,
          width: uploaded.width || null,
          height: uploaded.height || null,
          duration: uploaded.duration || null,
          thumbnail: uploaded.thumbnailUrl || null
        }
      }, {
        firestore: db,
        now: Date.now(),
        userId: user?.uid || null
      });
      setFondoUrl(uploaded.url);
      setFondoMediaId(media.mediaId || media.id || '');
      showToast("¡Fondo de proyector subido y registrado en Biblioteca!", "success");
    } catch (err) {
      console.error("Error subiendo fondo:", err);
      showToast("Error al subir el fondo.");
    } finally {
      setIsSaving(false);
      e.target.value = '';
    }
  };

  const requestExit = () => {
    if (isDirty) {
      setShowUnsavedModal(true);
      return;
    }
    navigate(returnTo);
  };

  const handleSave = async ({ navigateOnSuccess = true } = {}) => {
    if (saveInFlightRef.current) return false;
    if (!titulo || !letraRaw) {
      showToast("El título y la letra son obligatorios.");
      return;
    }

    saveInFlightRef.current = true;
    const operationRevision = editRevisionRef.current;
    setIsSaving(true);
    try {
      let newAudioUrl = audioUrl;
      
      if (audioFile) {
        showToast("Subiendo nueva pista...", "info");
        const storage = getStorage();
        const audioRef = ref(storage, `pistas/${Date.now()}_${audioFile.name}`);
        await uploadBytes(audioRef, audioFile);
        newAudioUrl = await getDownloadURL(audioRef);
      }

      const tonoNormalizado = normalizeKey(tono);
      const tonosAlternativosStr = Object.entries(tonosCantantes)
        .map(([name, key]) => `${name}: ${normalizeKey(key, tonoNormalizado)}`)
        .join(', ');

      const {
        resolvedSectionMedia,
        usageChanges: resolvedMediaUsageChanges
      } = await resolvePendingSectionMediaForSave(sectionMedia);

      const savedData = {
        titulo,
        artista,
        tonoOriginal: tonoNormalizado,
        etiquetas,
        multitracks,
        recursos,
        sectionMedia: resolvedSectionMedia,
        tonosAlternativos: tonosAlternativosStr,
        bpm: Number(bpm) || 0,
        letraRaw,
        audioUrl: newAudioUrl,
        youtubeUrl,
        fondoUrl,
        fondoMediaId: fondoMediaId || null,
        projectionStyle: normalizeProjectionStyle(projectionStyle),
        fechaActualizacion: new Date().toISOString()
      };
      const previous = initialServerSongRef.current || {};
      const metadataDefaults = {
        artista: '',
        etiquetas: [],
        multitracks: [],
        recursos: [],
        sectionMedia: {},
        tonosAlternativos: '',
        bpm: 0,
        audioUrl: '',
        youtubeUrl: '',
        fondoUrl: '',
        fondoMediaId: null,
        projectionStyle: normalizeProjectionStyle()
      };
      const metadataChanges = Object.fromEntries(Object.entries({
        titulo: savedData.titulo,
        artista: savedData.artista,
        tonoOriginal: savedData.tonoOriginal,
        etiquetas: savedData.etiquetas,
        multitracks: savedData.multitracks,
        recursos: savedData.recursos,
        sectionMedia: savedData.sectionMedia,
        tonosAlternativos: savedData.tonosAlternativos,
        bpm: savedData.bpm,
        audioUrl: savedData.audioUrl,
        youtubeUrl: savedData.youtubeUrl,
        fondoUrl: savedData.fondoUrl,
        fondoMediaId: savedData.fondoMediaId,
        projectionStyle: savedData.projectionStyle
      }).filter(([field, value]) => JSON.stringify(previous[field] ?? metadataDefaults[field] ?? null) !== JSON.stringify(value ?? null)));

      const lyricsChanged = previous.letraRaw !== savedData.letraRaw;
      const hasStoredFormatting = previous.lyricFormatting !== undefined && previous.lyricFormatting !== null;
      const needsV21ContentSave = formattingDirty || (lyricsChanged && hasStoredFormatting);
      const results = { content: 'unchanged', metadata: 'unchanged', media: 'unchanged' };
      const failures = [];

      if (needsV21ContentSave) {
        if (!v21Capability.canEditFormatting) {
          failures.push({ area: 'formato', error: { code: 'functions/failed-precondition', details: { code: 'feature-disabled' } } });
        } else if (!lyricFormattingDraft) {
          failures.push({ area: 'formato', error: { code: 'functions/failed-precondition', details: { code: 'reconciliation-required' } } });
        } else {
          setFormatSaveState({ status: 'saving', message: 'Guardando formato...' });
          const basePayload = {
            songId: id,
            lyricFormatting: lyricFormattingDraft,
            expectedLyricsHash: await computeLyricsHash(previous.letraRaw || ''),
            expectedFormattingHash: await computeFormattingHash(previous.lyricFormatting ?? null, { lyricsRaw: previous.letraRaw || '' }),
          };
          const kind = lyricsChanged ? 'lyrics-format' : 'format-only';
          try {
            const payload = validateV21SavePayloadSize({
              ...basePayload,
              ...(lyricsChanged ? { letraRaw: savedData.letraRaw } : {}),
              requestId: requestIdFor(kind, { ...basePayload, ...(lyricsChanged ? { letraRaw: savedData.letraRaw } : {}) }),
            });
            if (lyricsChanged) await saveLyricsAndFormattingV21(payload);
            else await saveLyricFormattingV21(payload);
            results.content = 'confirmed';
            commitConfirmedPatch({
              ...(lyricsChanged ? { letraRaw: savedData.letraRaw } : {}),
              lyricFormatting: lyricFormattingDraft,
            });
            setLyricFormattingStatus('valid');
            setConfirmedLyricFormatting(lyricFormattingDraft);
            setFormatSaveState(editRevisionRef.current === operationRevision
              ? { status: 'saved', message: 'Formato guardado correctamente.' }
              : { status: 'dirty', message: 'El guardado terminó, pero hay cambios nuevos pendientes.' });
            formattingRequestRef.current = null;
          } catch (error) {
            const described = describeV21CallableError(error);
            failures.push({ area: 'formato', error });
            setFormatSaveState({
              status: ['stale-lyrics', 'formatting-conflict', 'reconciliation-required'].includes(described.code) ? 'conflict' : 'error',
              message: described.message,
            });
          }
        }
      } else if (lyricsChanged) {
        try {
          await updateSongContent(id, savedData.letraRaw, previous.letraRaw);
          results.content = 'confirmed';
          commitConfirmedPatch({ letraRaw: savedData.letraRaw });
        } catch (error) {
          // El fallback transaccional SEGURO solo se activa si:
          // 1. El usuario es inequívocamente el Dueño (isOwnerUser(user)).
          // 2. El error es estrictamente de contrato legacy del backend (HTTP 400 "Payload inválido").
          // 3. Existe una versión original confiable cargada al iniciar el editor (previous.letraRaw).
          // NUNCA se activa ante errores de red, permisos, validación o si no es el dueño.
          if (isOwnerUser(user) && isLegacyContractError(error) && typeof previous.letraRaw === 'string') {
            try {
              const pendingMetadata = Object.keys(metadataChanges).length ? metadataChanges : null;
              await saveSongOwnerLegacyFallback({
                songId: id,
                user,
                originalSnapshot: previous,
                changes: {
                  letraRaw: savedData.letraRaw,
                  ...(pendingMetadata ? { metadata: pendingMetadata } : {})
                }
              });
              results.content = 'confirmed';
              commitConfirmedPatch({ letraRaw: savedData.letraRaw });
              if (pendingMetadata) {
                results.metadata = 'confirmed';
                commitConfirmedPatch(pendingMetadata);
              }
            } catch (fallbackError) {
              failures.push({ area: 'letra', error: fallbackError });
            }
          } else {
            failures.push({ area: 'letra', error });
          }
        }
      }

      if (Object.keys(metadataChanges).length && results.metadata !== 'confirmed') {
        try {
          await updateSongMetadata(id, metadataChanges);
          results.metadata = 'confirmed';
          commitConfirmedPatch(metadataChanges);
        } catch (error) {
          if (isOwnerUser(user) && isLegacyContractError(error) && typeof previous.letraRaw === 'string') {
            try {
              await saveSongOwnerLegacyFallback({
                songId: id,
                user,
                originalSnapshot: previous,
                changes: { metadata: metadataChanges }
              });
              results.metadata = 'confirmed';
              commitConfirmedPatch(metadataChanges);
            } catch (fallbackError) {
              failures.push({ area: 'metadatos', error: fallbackError });
            }
          } else {
            failures.push({ area: 'metadatos', error });
          }
        }
      }

      const mediaUsagePending = pendingMediaUsageRef.current.length > 0 || resolvedMediaUsageChanges.length > 0;
      const metadataAllowsMediaSync = results.metadata === 'confirmed' || (results.metadata === 'unchanged' && !Object.keys(metadataChanges).length);
      if (mediaUsagePending && metadataAllowsMediaSync) {
        try {
          await flushPendingMediaUsage(resolvedMediaUsageChanges);
          results.media = 'confirmed';
        } catch (usageError) {
          console.error('La cancion fue guardada, pero fallo la sincronizacion de uso multimedia:', usageError);
          failures.push({ area: 'biblioteca multimedia', error: usageError });
        }
      }

      if (failures.length) {
        const confirmed = Object.entries(results).filter(([, status]) => status === 'confirmed').map(([area]) => area);
        const pending = failures.map(({ area }) => area);
        const prefix = confirmed.length ? `Guardado parcial confirmado: ${confirmed.join(', ')}. ` : '';
        const conflict = failures.find(f => f.error?.code === 'failed-precondition' && (
          f.error?.details?.conflictType === 'CONCURRENCY_CONFLICT' ||
          String(f.error?.message || '').includes('modificada por otro usuario')
        ));
        if (conflict) {
          showToast(`Conflicto de concurrencia: La canción fue modificada por otro usuario mientras editabas. Tu borrador está seguro en pantalla.`, 'error');
        } else {
          showToast(`${prefix}Pendiente: ${pending.join(', ')}. Tus cambios se conservaron.`);
        }
        return false;
      }

      if (stemsNuevosCount > 0) {
        try {
          await addDoc(collection(db, 'notificaciones'), {
            titulo: `🎶 Pistas Actualizadas: ${titulo}`,
            mensaje: `Se han añadido ${stemsNuevosCount} pistas/secuencias nuevas a esta cancion.`,
            destinatarios: ['all'],
            emisorId: user?.uid,
            fechaCreacion: new Date().toISOString()
          });
        } catch (notificationError) {
          console.error('La cancion se guardo, pero no se pudo crear la notificacion:', notificationError);
        }
      }

      setAudioUrl(newAudioUrl);
      setAudioFile(null);
      setSectionMedia(resolvedSectionMedia);
      setStemsNuevosCount(0);
      commitConfirmedPatch(savedData);

      if (editRevisionRef.current !== operationRevision) {
        showToast('El guardado terminó, pero hay cambios nuevos pendientes.', 'info');
        return false;
      }

      showToast("¡Cancion actualizada exitosamente!", "success");
      if (navigateOnSuccess) {
        setTimeout(() => navigate(returnTo), 1500); // Volver al origen tras leer el mensaje
      }
      return true;
    } catch (error) {
      console.error("Error al actualizar en Firebase:", error);
      showToast("Error al actualizar la cancion.");
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSaveAndExit = async () => {
    if (isSaving || isSavingAndExiting) return;
    setIsSavingAndExiting(true);
    try {
      const saved = await handleSave({ navigateOnSuccess: true });
      if (saved === true) setShowUnsavedModal(false);
    } finally {
      setIsSavingAndExiting(false);
    }
  };

  const toggleSingerTone = (cantante) => {
    setTonosCantantes(prev => {
      const next = { ...prev };
      if (next[cantante] !== undefined) delete next[cantante];
      else next[cantante] = '';
      return next;
    });
  };

  if (isLoading) {
    return <div className="flex justify-center items-center h-64 text-zinc-500 font-bold animate-pulse">Cargando cancion...</div>;
  }

  const isOwner = isOwnerUser(user);
  const canEditLyrics = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_LYRICS);
  const canEditChords = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_CHORDS);
  const canEditStructure = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_STRUCTURE);
  const canEditMetadata = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_METADATA);
  const canEditAny = canEditLyrics || canEditChords || canEditStructure || canEditMetadata;
  const hasAllSongPermissions = canEditLyrics && canEditChords && canEditStructure && canEditMetadata;
  const canViewSongs = isOwner || hasPermission(user, PERMISSIONS.SONGS_VIEW) || canEditAny;

  if (!canViewSongs) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center p-6 bg-zinc-950 rounded-3xl border border-white/10 max-w-md mx-auto my-12">
        <AlertCircle size={48} className="text-red-500 mb-4" />
        <h2 className="text-2xl font-black text-white">Acceso Denegado</h2>
        <p className="text-zinc-400 mt-2 text-sm">No tienes permisos para ver ni editar canciones en KADOSH.</p>
        <button
          type="button"
          onClick={() => navigate(returnTo)}
          className="mt-6 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition-colors"
        >
          Volver
        </button>
      </div>
    );
  }

  // Juntamos los cantantes activos con los que ya estaban guardados por si alguno se eliminó del equipo
  const allSingers = Array.from(new Set([...cantantesDisponibles, ...Object.keys(tonosCantantes)]));
  const qualityBadges = getSongQualityBadges({
    titulo,
    tonoOriginal: tono,
    letraRaw,
    recursos,
    sectionMedia,
    fondoUrl
  });

  const handleOpenMusicAI = () => {
    try {
      sessionStorage.setItem('kadosh_music_ai_draft', JSON.stringify({
        titulo,
        artista,
        tono,
        letraRaw,
        youtubeUrl
      }));
    } catch {
      // Ignorar error de guardado en sessionStorage
    }
    navigate('/music-ai');
  };

  return (
    <div className="max-w-5xl mx-auto animate-in fade-in duration-500">
      {/* Cabecera Compacta Responsiva (Móvil y Escritorio) */}
      <header className="mb-4 sm:mb-6 flex flex-row items-center justify-between gap-2 sm:gap-4 rounded-2xl sm:rounded-3xl border border-white/10 bg-zinc-950/45 p-3.5 sm:p-5 md:p-6 backdrop-blur-sm">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="p-2 sm:p-3 bg-amber-500/10 text-amber-300 border border-amber-500/20 rounded-xl sm:rounded-2xl shrink-0">
            <Edit3 size={22} className="sm:w-7 sm:h-7" />
          </div>
          <div>
            <h1 className="text-lg sm:text-2xl md:text-3xl font-black text-white tracking-tight">Editar Canción</h1>
            <p className="text-zinc-400 text-xs sm:text-sm font-medium hidden sm:block">Gestiona contenido, tonos, pistas de audio y recursos de ensayo.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canAccessMusicAI(user) && (
            <button
              type="button"
              onClick={handleOpenMusicAI}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-black uppercase text-violet-300 hover:bg-violet-500/20 transition-colors shadow-sm shrink-0"
              title="Abrir en KADOSH Music AI para estructurar letras y acordes"
            >
              <Sparkles size={13} className="text-violet-400" />
              <span className="hidden sm:inline">Music AI</span>
            </button>
          )}

          <button onClick={requestExit} className="kp-button-secondary inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-bold text-xs sm:text-sm transition-colors active:scale-95 shrink-0">
            <ArrowLeft size={15} />
            <span>Volver</span>
          </button>
        </div>
      </header>

      {/* Barra de Estado Compacta (Guardado + Calidad) */}
      <div className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-2.5 sm:p-3 text-xs ${
        isDirty
          ? 'border-amber-500/25 bg-amber-500/10 text-amber-100'
          : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-100'
      }`}>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full shrink-0 ${isDirty ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`} />
          <span className="font-black uppercase tracking-wider text-[11px]">
            {isDirty ? 'Cambios sin guardar' : 'Guardado'}
          </span>
          <span className="text-zinc-500 hidden md:inline">•</span>
          <span className="text-[11px] opacity-75 hidden md:inline">
            {isDirty
              ? 'Guarda antes de salir para no perder los cambios.'
              : 'El contenido coincide con la última versión guardada.'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {qualityBadges.map(badge => (
            <span
              key={badge.label}
              className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shrink-0 ${
                badge.tone === 'success'
                  ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300'
                  : badge.tone === 'warning'
                    ? 'border-amber-500/20 bg-amber-500/10 text-amber-300'
                    : 'border-zinc-500/20 bg-zinc-500/10 text-zinc-400'
              }`}
            >
              {badge.label}
            </span>
          ))}

          {isDirty && (
            <button
              type="button"
              onClick={() => handleSave({ navigateOnSuccess: false })}
              disabled={isSaving || !canEditAny}
              title={!canEditAny ? 'Solo consulta (sin permisos de guardado)' : 'Guardar'}
              className="ml-1 rounded-xl bg-amber-500 px-3 py-1 text-[11px] font-black uppercase tracking-wide text-zinc-950 hover:bg-amber-400 disabled:opacity-50 transition-all shrink-0"
            >
              {isSaving ? '...' : !canEditAny ? 'Consulta' : 'Guardar'}
            </button>
          )}
        </div>
      </div>

      {/* Selector de Modo de Edición: KADOSH Studio vs Clásico */}
      <div className="mb-4 sm:mb-6 flex flex-row items-center justify-between gap-2 p-1.5 sm:p-2 rounded-2xl sm:rounded-3xl bg-zinc-950/60 border border-white/10 backdrop-blur-sm">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setEditorMode('studio')}
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs font-black uppercase tracking-wider transition-all ${
              editorMode === 'studio'
                ? 'bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20 scale-[1.02]'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-900/60'
            }`}
          >
            <Sparkles size={14} className={editorMode === 'studio' ? 'text-zinc-950' : 'text-amber-400'} />
            <span>KADOSH Studio</span>
          </button>

          <button
            type="button"
            onClick={() => setEditorMode('classic')}
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs font-black uppercase tracking-wider transition-all ${
              editorMode === 'classic'
                ? 'bg-zinc-800 text-white shadow-md border border-white/10 scale-[1.02]'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-900/60'
            }`}
          >
            <Edit3 size={14} />
            <span>Editor Clásico</span>
          </button>
        </div>

        <span className="text-[11px] text-zinc-500 font-bold px-2 hidden md:inline">
          {editorMode === 'studio'
            ? 'Edición guiada en 5 pasos (Datos, Estructura, Letra, Acordes, Vista previa)'
            : 'Formulario estándar y editor de texto sin procesar'}
        </span>
      </div>

      {editorMode === 'studio' ? (
        <KadoshStudio
          titulo={titulo}
          setTitulo={setTitulo}
          artista={artista}
          setArtista={setArtista}
          tono={tono}
          setTono={setTono}
          bpm={bpm}
          setBpm={setBpm}
          etiquetas={etiquetas}
          setEtiquetas={setEtiquetas}
          tonosCantantes={tonosCantantes}
          setTonosCantantes={setTonosCantantes}
          onOpenSingerModal={() => setShowSingerModal(true)}
          tonosDisponibles={TONOS_DISPONIBLES}
          etiquetasDisponibles={ETIQUETAS_DISPONIBLES}
          detectedKey={detectedKey}
          letraRaw={letraRaw}
          setLetraRaw={setLetraRaw}
          fondoUrl={fondoUrl}
          projectionStyle={projectionStyle}
          onProjectionStyleChange={setProjectionStyle}
          handleSave={handleSave}
          isSaving={isSaving}
          isDirty={isDirty}
          user={user}
        />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {!hasAllSongPermissions && (
          <div className="col-span-1 lg:col-span-2 p-4 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-zinc-900 to-zinc-950 text-zinc-200 shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Lock className="text-amber-400 shrink-0 mt-0.5" size={18} />
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
                    🔒 Edición de texto plano restringida
                  </h4>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Tienes permisos parciales de edición. Para evitar desajustes accidentales entre acordes, letra y estructura, la edición en texto sin procesar está bloqueada. Utiliza KADOSH Studio para modificar de forma segura los elementos autorizados.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorMode('studio')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs uppercase tracking-wider shadow-md shrink-0 active:scale-95 transition-all"
              >
                <Sparkles size={14} />
                <span>Abrir KADOSH Studio</span>
              </button>
            </div>
          </div>
        )}

        {/* Metadatos */}
        <div className="kp-card p-6 rounded-3xl h-fit grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SongMetadataForm
              titulo={titulo}
              onTituloChange={setTitulo}
              artista={artista}
              onArtistaChange={setArtista}
              tono={tono}
              onTonoChange={setTono}
              bpm={bpm}
              onBpmChange={setBpm}
              etiquetas={etiquetas}
              onToggleEtiqueta={(tag) => setEtiquetas(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])}
              tonosCantantes={tonosCantantes}
              onOpenSingerModal={() => setShowSingerModal(true)}
              tonosDisponibles={TONOS_DISPONIBLES}
              etiquetasDisponibles={ETIQUETAS_DISPONIBLES}
              detectedKey={detectedKey}
              normalizeKey={normalizeKey}
              formatoAcordes={formatoAcordes}
              notacion={notacion}
              canEditMetadata={canEditMetadata}
            />

            <SongResourcesPanel
              fondoUrl={fondoUrl}
              onFondoUrlChange={handleFondoUrlChange}
              onUploadFondo={handleUploadFondo}
              isUploadingFondo={isSaving}
              projectionStyle={projectionStyle}
              onProjectionStyleChange={setProjectionStyle}
              canEditProjectionStyle={canEditLyrics && v21Capability.canEditProjectionStyle}
              canEditFormatting={canEditLyrics && v21Capability.canEditFormatting}
              lyricFormattingEditor={canEditLyrics && v21Capability.canEditFormatting && <LyricFormattingDraftEditor
                key={id}
                lyricsRaw={letraRaw}
                sections={parsedSections}
                projectionStyle={projectionStyle}
                initialFormatting={confirmedLyricFormatting}
                formattingStatus={lyricFormattingStatus}
                saveStatus={formatSaveState.status}
                saveMessage={formatSaveState.message}
                onDraftChange={handleFormattingDraftChange}
              />}
              audioUrl={audioUrl}
              audioRef={audioRef}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              volume={volume}
              isMuted={isMuted}
              onToggleAudio={toggleAudio}
              onSeek={handleSeek}
              onVolumeChange={handleVolumeChange}
              onToggleMute={toggleMute}
              onAudioFileChange={(e) => setAudioFile(e.target.files[0])}
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={(e) => setDuration(e.target.duration)}
              onAudioEnded={() => setIsPlaying(false)}
              youtubeUrl={youtubeUrl}
              onYoutubeUrlChange={setYoutubeUrl}
              multitracks={multitracks}
              nombreStem={nombreStem}
              onNombreStemChange={setNombreStem}
              customStemName={customStemName}
              onCustomStemNameChange={setCustomStemName}
              onUploadStem={handleUploadStem}
              onRemoveStem={removeStem}
              recursos={recursos}
              nuevoRecurso={nuevoRecurso}
              onNuevoRecursoChange={setNuevoRecurso}
              onAddRecurso={handleAddRecurso}
              onUploadPDF={handleUploadPDF}
              onRemoveRecurso={removeRecurso}
              instrumentosRecursos={INSTRUMENTOS_RECURSOS}
              sectionMediaProps={{
                sections: parsedSections,
                sectionMedia: sectionMedia,
                isSaving: isSaving,
                getSectionKey: getSectionKey,
                getSectionDraft: getSectionDraft,
                updateSectionDraft: updateSectionDraft,
                onSelectLibraryResource: handleSelectLibrarySectionMedia,
                onAddUrlResource: addSectionMediaResource,
                onUploadResource: uploadSectionMediaResource,
                onUpdateResource: updateSectionMediaResource,
                onRemoveResource: removeSectionMediaResource,
              }}
              isSaving={isSaving}
              formatTime={formatTime}
            />

            <div className="col-span-2 pt-4 mt-2 border-t border-zinc-100 dark:border-zinc-800">
              <button
                onClick={canEditAny ? handleSave : undefined}
                disabled={isSaving || !canEditAny}
                className="kp-button-primary w-full flex items-center justify-center gap-2 py-3 px-6 rounded-xl text-sm font-bold disabled:opacity-50 transition-all active:scale-95"
              >
                {!canEditAny ? <Lock size={18} /> : <Save size={18} />}
                <span>{isSaving ? 'Guardando...' : !canEditAny ? 'Solo Consulta (Sin Permisos de Guardado)' : 'Guardar Cambios'}</span>
              </button>
            </div>
        </div>

        {/* Editor de Letra */}
        <div className="kp-card p-6 rounded-3xl flex flex-col h-[430px] md:h-[640px]">
          <div className="mb-3">
            <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-2 flex justify-between items-center">
              <span>Estructura de la Cancion</span>
              <div className="flex items-center gap-3">
                <button 
                  type="button" 
                  onClick={() => setShowExample(!showExample)}
                  className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-xs font-semibold underline decoration-blue-300 dark:decoration-blue-500/50 underline-offset-2 transition-colors"
                >
                  {showExample ? 'Ocultar ejemplo' : 'Ver ejemplo'}
                </button>
                <span className="text-zinc-400 font-normal text-xs hidden sm:inline">Usa formato americano [C], [F#m]</span>
              </div>
            </label>
            <div className="flex flex-wrap gap-2 mb-3">
              {['Intro', 'Verso 1', 'Verso 2', 'Pre-Coro', 'Pre-Coro 2', 'Coro', 'Puente', 'Instrumental', 'Espontáneo'].map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => insertarEtiqueta(tag)}
                  disabled={!hasAllSongPermissions || !canEditStructure}
                  className="px-3 py-1 text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  + {tag}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mb-3">
              <button
                type="button"
                onClick={handleCleanFormat}
                disabled={!letraRaw.trim() || !hasAllSongPermissions || !canEditStructure || !canEditLyrics}
                className="px-3 py-1.5 text-xs font-bold bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors disabled:opacity-50 flex items-center gap-1 disabled:cursor-not-allowed"
              >
                <Scissors size={13}/> Limpiar formato
              </button>
              <button
                type="button"
                onClick={handleDetectSections}
                disabled={!letraRaw.trim() || !hasAllSongPermissions || !canEditStructure}
                className="px-3 py-1.5 text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors disabled:opacity-50 flex items-center gap-1 disabled:cursor-not-allowed"
              >
                <Wand2 size={13}/> Detectar secciones
              </button>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              {CUE_PRESETS.map(cue => (
                <button
                  key={cue}
                  type="button"
                  onClick={() => insertarIndicacion(cue)}
                  disabled={!hasAllSongPermissions || !canEditStructure}
                  className="px-3 py-1 text-xs font-bold bg-violet-50 text-violet-700 hover:bg-violet-100 rounded-lg border border-violet-200 transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  * {cue}
                </button>
              ))}
            </div>
            
            {showExample && (
              <div className="p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-700 dark:text-slate-300 animate-in fade-in slide-in-from-top-1 mb-2">
                <p className="font-bold text-slate-900 dark:text-white mb-2 font-sans">Así debe estructurarse tu texto:</p>
                # Verso 1<br/>
                [G]Esta es la primera [D]línea<br/>
                [Em]Y los acordes van [C]pegados<br/><br/>
                # Coro<br/>
                [G]Canto con a[D]legría
              </div>
            )}
          </div>
          <textarea 
            value={letraRaw} 
            onChange={(e) => hasAllSongPermissions && setLetraRaw(e.target.value)} 
            readOnly={!hasAllSongPermissions}
            className={`kp-input flex-1 w-full p-4 rounded-2xl text-sm font-mono whitespace-pre-wrap resize-none ${
              !hasAllSongPermissions ? 'bg-zinc-950/70 text-zinc-300 cursor-not-allowed border-amber-500/20' : ''
            }`}
          ></textarea>
        </div>
      </div>
      )}

      {/* Modal Rediseñado Profesional de Cantantes */}
      <SingerToneModal
        isOpen={showSingerModal}
        onClose={() => setShowSingerModal(false)}
        songTitle={titulo}
        originalKey={tono}
        tonosCantantes={tonosCantantes}
        onApply={(newTonos) => setTonosCantantes(newTonos)}
        teamMembers={teamMembers}
        allSingers={allSingers}
        tonosDisponibles={TONOS_DISPONIBLES}
      />

      {showUnsavedModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-zinc-950 p-6 text-white shadow-2xl">
            <div className="mb-5 flex items-start gap-3">
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3 text-amber-200">
                <AlertCircle size={22} />
              </div>
              <div>
                <h3 className="text-lg font-black">Cambios sin guardar</h3>
                <p className="mt-1 text-sm font-semibold leading-relaxed text-zinc-400">
                  Hay cambios en esta cancion que todavia no se han guardado.
                </p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setShowUnsavedModal(false)}
                className="rounded-2xl border border-white/10 bg-zinc-900 px-4 py-3 text-xs font-black uppercase text-zinc-300 hover:bg-zinc-800"
              >
                Seguir editando
              </button>
              <button
                type="button"
                onClick={() => navigate(returnTo)}
                className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-xs font-black uppercase text-red-100 hover:bg-red-500/20"
              >
                Salir sin guardar
              </button>
              <button
                type="button"
                onClick={handleSaveAndExit}
                disabled={isSaving || isSavingAndExiting || !canEditAny}
                className="rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-black uppercase text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSavingAndExiting ? 'Guardando...' : !canEditAny ? 'Solo consulta' : 'Guardar y salir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}

    </div>
  );
};

export default EditSong;

