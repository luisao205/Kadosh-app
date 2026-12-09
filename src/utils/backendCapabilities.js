/**
 * KADOSH - Detección y Gestión de Capacidades del Backend.
 *
 * Permite al frontend evaluar proactivamente qué funciones y permisos
 * son admitidos por el backend activo (servidor legacy de producción vs emulador v2.1+).
 * Evita deliberadamente provocar errores HTTP 400 y bloquea la aplicación
 * parcial automática sin consentimiento explícito del propietario.
 */

import { PRODUCTION_DEPLOYED_PERMISSIONS } from './permissions.js';

// Catálogo de permisos extendidos que requieren backend v2.1+ (Fase 3/4)
export const EXTENDED_V21_PERMISSIONS = Object.freeze(new Set([
  'songs.editStructure'
]));

/**
 * Evalúa si el backend activo admite permisos extendidos v2.1 (como songs.editStructure).
 *
 * Fuentes de verdad evaluadas dinámicamente:
 * 1. window.__KADOSH_E2E_EMULATORS__: activo cuando se usan emuladores locales de Firebase.
 * 2. window.__KADOSH_BACKEND_CAPABILITIES__?.supportsExtendedSongPermissions: control dinámico de versión.
 * 3. VITE_USE_FIREBASE_EMULATORS: variable de entorno de Vite para emuladores locales.
 * 4. Fallback seguro: false si está conectado a producción sin despliegue de Functions v2.1.
 */
export const isExtendedPermissionSupported = () => {
  if (typeof window !== 'undefined') {
    if (window.__KADOSH_E2E_EMULATORS__ === true) return true;
    if (window.__KADOSH_BACKEND_CAPABILITIES__?.supportsExtendedSongPermissions === true) return true;
  }
  if (typeof process !== 'undefined' && process.env) {
    if (process.env.KADOSH_BACKEND_V21 === 'true') return true;
    if (process.env.KADOSH_E2E_SAFE === 'true' && process.env.KADOSH_E2E_TARGET === 'firebase-emulators') return true;
  }
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') return true;
  }
  return false;
};

/**
 * Consulta si un permiso individual está soportado por el backend activo.
 *
 * @param {string} permission Identificador del permiso
 * @returns {boolean} true si el servidor actual lo acepta en su catálogo
 */
export const isPermissionSupportedByBackend = (permission) => {
  if (!permission) return false;
  if (PRODUCTION_DEPLOYED_PERMISSIONS.has(permission)) return true;
  if (EXTENDED_V21_PERMISSIONS.has(permission)) {
    return isExtendedPermissionSupported();
  }
  return false;
};

/**
 * Identifica permisos no soportados dentro de un diccionario de cambios masivos.
 * Ignora permisos en estado 'keep' (no modificar).
 *
 * @param {Object} bulkChanges Diccionario { [permission]: 'keep' | 'allow' | 'deny' | 'inherit' }
 * @returns {Array<[string, string]>} Lista de pares [permission, state] incompatibles
 */
export const getUnsupportedBulkChanges = (bulkChanges = {}) => {
  return Object.entries(bulkChanges).filter(([permission, state]) => {
    if (state === 'keep' || !state) return false;
    return !isPermissionSupportedByBackend(permission);
  });
};

/**
 * Identifica permisos no soportados dentro de los overrides de un usuario individual.
 * Solo evalúa aquellos que difieren de lo ya guardado o que se intentan aplicar.
 *
 * @param {Object} draftOverrides Diccionario { [permission]: boolean }
 * @param {Object} currentSavedOverrides Diccionario actual en base de datos
 * @returns {Array<string>} Lista de permisos incompatibles
 */
export const getUnsupportedIndividualOverrides = (draftOverrides = {}, currentSavedOverrides = {}) => {
  const unsupported = new Set();
  
  // Revisar claves agregadas o modificadas en draftOverrides
  for (const [permission, value] of Object.entries(draftOverrides)) {
    if (value !== currentSavedOverrides?.[permission] && !isPermissionSupportedByBackend(permission)) {
      unsupported.add(permission);
    }
  }

  // Revisar claves eliminadas que no sean compatibles
  for (const permission of Object.keys(currentSavedOverrides || {})) {
    if (draftOverrides[permission] === undefined && !isPermissionSupportedByBackend(permission)) {
      unsupported.add(permission);
    }
  }

  return Array.from(unsupported);
};
