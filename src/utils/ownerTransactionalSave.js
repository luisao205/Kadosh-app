import { doc, runTransaction } from 'firebase/firestore';
import { isOwnerUser } from './permissions.js';

/**
 * Detecta si el error recibido desde Cloud Functions corresponde específicamente
 * a la incompatibilidad de contrato del backend actualmente desplegado en producción
 * (assertExactPayload exigiendo únicamente ["songId", "letraRaw"] o assertMetadataChanges).
 * 
 * NUNCA clasifica errores de red, permisos, validación de datos o concurrencia como errores de contrato.
 */
export const isLegacyContractError = (error) => {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '');
  const detailsMsg = String(error.details?.message || '');
  const fullText = `${message} ${detailsMsg}`;

  const isInvalidArgument = code === 'invalid-argument' || code === 'functions/invalid-argument';
  if (!isInvalidArgument) return false;

  // Reconocimiento estricto del rechazo de assertExactPayload o assertMetadataChanges en backend legacy
  return fullText.includes('Payload inválido') || fullText.includes('Cambio de metadatos no permitido');
};

/**
 * Operación transaccional segura exclusiva para el Propietario (Owner) ante backend legacy.
 * 
 * Garantías de Seguridad:
 * 1. Autorización estricta: Solo ejecutable si isOwnerUser(user) es true.
 * 2. Concurrencia optimista obligatoria: Requiere originalSnapshot.letraRaw confiable.
 * 3. Lectura atómica previa (transaction.get): Verifica si letraRaw cambió en Firestore.
 * 4. Si el contenido fue modificado concurrentemente por otra sesión, RECHAZA con CONCURRENCY_CONFLICT.
 * 5. Protección de formato V2.1: Si la canción contiene lyricFormatting, impide sobrescrituras destructivas.
 * 6. Actualización delta: Solo muta campos autorizados (letraRaw y/o metadata específica), nunca el documento entero.
 * 7. Metadatos de auditoría: Registra fechaActualizacion, ultimaModificacionPor y modificadoPorUid.
 */
export const saveSongOwnerLegacyFallback = async ({
  songId,
  user,
  originalSnapshot,
  changes = {},
  firestoreInstance = null
}) => {
  if (!isOwnerUser(user)) {
    const permErr = new Error('No tienes autorización de propietario para este guardado.');
    permErr.code = 'permission-denied';
    throw permErr;
  }

  if (!songId || typeof songId !== 'string') {
    const argErr = new Error('Identificador de canción inválido.');
    argErr.code = 'invalid-argument';
    throw argErr;
  }

  if (!originalSnapshot || typeof originalSnapshot.letraRaw !== 'string') {
    const stateErr = new Error('No existe una versión original confiable para validar concurrencia. No se puede realizar el guardado.');
    stateErr.code = 'failed-precondition';
    throw stateErr;
  }

  let dbInstance = firestoreInstance;
  if (!dbInstance) {
    const firebaseModule = await import('../config/firebase.js');
    dbInstance = firebaseModule.db;
  }

  const songRef = doc(dbInstance, 'canciones', songId);

  return runTransaction(dbInstance, async (transaction) => {
    const currentSnap = await transaction.get(songRef);
    if (!currentSnap.exists()) {
      const notFoundErr = new Error('La canción no existe en la base de datos.');
      notFoundErr.code = 'not-found';
      throw notFoundErr;
    }

    const currentData = currentSnap.data() || {};
    const serverLetraRaw = typeof currentData.letraRaw === 'string' ? currentData.letraRaw : '';
    const baselineLetraRaw = originalSnapshot.letraRaw;

    // Control estricto de concurrencia optimista
    if (serverLetraRaw !== baselineLetraRaw) {
      const conflictErr = new Error('Conflicto de concurrencia: La canción fue modificada por otro usuario mientras editabas.');
      conflictErr.code = 'failed-precondition';
      conflictErr.details = {
        conflictType: 'CONCURRENCY_CONFLICT',
        serverLetraRaw,
        baselineLetraRaw,
        message: 'La canción ha sido modificada por otro usuario mientras editabas.'
      };
      throw conflictErr;
    }

    // Blindaje de formato de proyección V2.1
    const hasRichFormatting = currentData.lyricFormatting !== undefined && currentData.lyricFormatting !== null;
    if (hasRichFormatting && changes.letraRaw !== undefined && changes.letraRaw !== serverLetraRaw) {
      const formattingErr = new Error('Esta canción posee formato enriquecido de proyección V2.1. Requiere el motor V2.1 para guardar letra.');
      formattingErr.code = 'failed-precondition';
      formattingErr.details = { conflictType: 'FORMATTING_GUARD_CONFLICT' };
      throw formattingErr;
    }

    // Construcción del delta atómico (solo campos modificados)
    const updateDelta = {};

    if (changes.letraRaw !== undefined) {
      if (typeof changes.letraRaw !== 'string' || changes.letraRaw.length > 100000) {
        const valErr = new Error('Contenido de letraRaw inválido.');
        valErr.code = 'invalid-argument';
        throw valErr;
      }
      updateDelta.letraRaw = changes.letraRaw;
    }

    if (changes.metadata && typeof changes.metadata === 'object' && !Array.isArray(changes.metadata)) {
      const allowedMetadataKeys = [
        'titulo', 'artista', 'tonoOriginal', 'tonosAlternativos', 'etiquetas', 'bpm',
        'youtubeUrl', 'projectionStyle', 'sectionMedia', 'multitracks', 'recursos',
        'audioUrl', 'fondoUrl', 'fondoMediaId'
      ];

      for (const [key, value] of Object.entries(changes.metadata)) {
        if (allowedMetadataKeys.includes(key) && value !== undefined) {
          updateDelta[key] = value;
        }
      }
    }

    const nowIso = new Date().toISOString();
    updateDelta.fechaActualizacion = nowIso;
    updateDelta.ultimaModificacionPor = user.email || user.displayName || user.uid || 'dueño';
    updateDelta.modificadoPorUid = user.uid || null;

    transaction.update(songRef, updateDelta);

    return {
      ok: true,
      appliedFields: Object.keys(updateDelta),
      fechaActualizacion: nowIso
    };
  });
};
