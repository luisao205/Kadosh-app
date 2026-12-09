import { useMemo, useState, useEffect } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  UsersRound,
  CheckCircle2,
  XCircle,
  Music,
  ArrowLeft,
  Check,
  Shield,
  AlertCircle
} from 'lucide-react';
import { functions } from '../../config/firebase';
import {
  PERMISSION_GROUPS,
  PERMISSIONS,
  ROLE_KEYS,
  getRoleDefaults,
  getRoleKey,
  isOwnerUser,
  overrideCount,
  permissionLabel,
  sanitizeOverrides,
  hasPermission,
  getMemberDisplayName,
  getMemberEmail,
  SONG_STUDIO_PERMISSIONS,
  PRODUCTION_DEPLOYED_PERMISSIONS
} from '../../utils/permissions';
import {
  isPermissionSupportedByBackend,
  getUnsupportedBulkChanges,
  getUnsupportedIndividualOverrides
} from '../../utils/backendCapabilities';
import { GROUP_PERMISSION_PRESETS, MULTIMEDIA_COMPLETE_PRESET, MULTIMEDIA_TOTAL_PRESET } from '../../utils/permissionPresets';
import { useFeedback } from '../ui/FeedbackProvider';

const ROLE_LABELS = {
  dueno: 'Dueño',
  admin: 'Administrador',
  multimedia: 'Multimedia',
  musico: 'Músico',
  cantante: 'Cantante',
  pastor: 'Pastor',
  predicador: 'Predicador'
};

const TABS = [
  { id: 'members', label: 'Integrantes' },
  { id: 'bulk', label: 'Edición múltiple' },
  { id: 'roles', label: 'Roles' },
  { id: 'music-ai', label: 'Acceso a Music AI' }
];

export { PRODUCTION_DEPLOYED_PERMISSIONS, SONG_STUDIO_PERMISSIONS };

const updateRolePermissionDefaults = httpsCallable(functions, 'updateRolePermissionDefaults');
const updateUserPermissionOverrides = httpsCallable(functions, 'updateUserPermissionOverrides');
const bulkUpdateUserPermissionOverrides = httpsCallable(functions, 'bulkUpdateUserPermissionOverrides');
const setMusicAIAccessCallable = httpsCallable(functions, 'setMusicAIAccess');

const roleLabel = (userOrRole) => ROLE_LABELS[getRoleKey(userOrRole)] || userOrRole?.rol || userOrRole || 'Sin rol';
const displayName = (user) => getMemberDisplayName(user);

// Item individual de permiso
const MemberPermissionItem = ({ permission, user, roleDefaults, values, onChange, isSpotlight = false }) => {
  const explicit = values?.[permission];
  const roleAllows = roleDefaults?.[permission] === true;
  const effective = explicit === undefined ? roleAllows : explicit;
  const origin = explicit === undefined ? `Por rol ${roleLabel(user)}` : explicit ? 'Permitido especialmente' : 'Denegado especialmente';
  const value = explicit === true ? 'allow' : explicit === false ? 'deny' : 'inherit';
  const currentSaved = user?.permissionOverrides?.[permission];
  const hasPendingChange = explicit !== currentSaved;
  const isSupported = isPermissionSupportedByBackend(permission);

  return (
    <div className={`grid gap-2 border-t border-white/5 pt-3 sm:grid-cols-[minmax(0,1fr)_190px] sm:items-center ${isSpotlight ? 'bg-white/[0.02] p-2.5 rounded-xl border border-white/5' : ''}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold text-zinc-200">{permissionLabel(permission)}</p>
          {!isSupported && (
            <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
              No disponible hasta actualizar el servidor
            </span>
          )}
          {hasPendingChange && (
            <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
              ✏️ Cambio pendiente: {explicit === undefined ? 'Heredar rol' : explicit ? 'Permitir' : 'Denegar'}
            </span>
          )}
        </div>
        <p className={`mt-1 text-[11px] font-bold ${effective ? 'text-emerald-300' : 'text-rose-300'}`}>
          {effective ? 'Permitido' : 'No permitido'}{' '}
          <span className="font-medium text-zinc-500">- {origin}</span>
        </p>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          Rol {roleLabel(user)}: {roleAllows ? 'Permitido' : 'No permitido'}
        </p>
        {hasPendingChange && !isSupported && (
          <p className="mt-1 text-[10px] text-amber-400 font-bold">
            ⚠️ No disponible en este servidor. Cámbialo a "Usar permiso del rol" para poder guardar.
          </p>
        )}
      </div>
      <select
        value={value}
        onChange={(event) => onChange(permission, event.target.value)}
        className="kp-input w-full rounded-lg px-2 py-2 text-xs font-bold"
      >
        <option value="inherit">Usar permiso del rol</option>
        <option value="allow">Permitir (Excepción)</option>
        <option value="deny">Denegar (Excepción)</option>
      </select>
    </div>
  );
};

// Item de permiso para edición masiva (4 estados: keep, allow, deny, inherit)
const BulkPermissionItem = ({ permission, selectedMembers, bulkChanges, onBulkChange, isSpotlight = false }) => {
  const currentAction = bulkChanges?.[permission] || 'keep';
  const isSupported = isPermissionSupportedByBackend(permission);

  // Detección de estado mixto
  const memberStates = selectedMembers.map((m) => hasPermission(m, permission));
  const hasMembers = selectedMembers.length > 0;
  const allAllowed = hasMembers && memberStates.every((s) => s === true);
  const allDenied = hasMembers && memberStates.every((s) => s === false);
  const isMixed = hasMembers && !allAllowed && !allDenied;

  return (
    <div className={`grid gap-2 border-t border-white/5 pt-3 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center ${isSpotlight ? 'bg-white/[0.02] p-2.5 rounded-xl border border-white/5' : ''}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold text-zinc-200">{permissionLabel(permission)}</p>
          {!isSupported && (
            <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              No disponible hasta actualizar el servidor
            </span>
          )}
          {isMixed && (
            <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
              ⚠️ Estados diferentes
            </span>
          )}
          {allAllowed && (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              Todos permitido
            </span>
          )}
          {allDenied && (
            <span className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
              Todos denegado
            </span>
          )}
          {!hasMembers && (
            <span className="text-[10px] text-zinc-500">Sin integrantes</span>
          )}
          {currentAction !== 'keep' && (
            <span className="rounded-md border border-indigo-500/30 bg-indigo-500/20 px-2 py-0.5 text-[10px] font-black text-indigo-300">
              ✏️ Acción: {currentAction === 'allow' ? 'Permitir a los seleccionados' : currentAction === 'deny' ? 'Denegar a los seleccionados' : 'Heredar del rol en seleccionados'}
            </span>
          )}
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">
          {hasMembers
            ? `${memberStates.filter(Boolean).length} de ${selectedMembers.length} integrantes tienen este permiso actualmente.`
            : 'Selecciona integrantes para ver su estado actual.'}
        </p>
        {!isSupported && currentAction !== 'keep' && (
          <p className="mt-1 text-[10px] text-amber-300 font-bold">
            ⚠️ No disponible en este servidor. Cámbialo a "No modificar" para poder aplicar los demás cambios.
          </p>
        )}
      </div>
      <select
        value={currentAction}
        onChange={(event) => onBulkChange(permission, event.target.value)}
        className={`kp-input w-full rounded-lg px-2.5 py-2 text-xs font-bold transition-colors ${
          currentAction !== 'keep' ? 'border-indigo-500 bg-indigo-950/40 text-indigo-200' : ''
        }`}
      >
        <option value="keep">No modificar (Mantener actual)</option>
        <option value="allow">Permitir a los seleccionados</option>
        <option value="deny">Denegar a los seleccionados</option>
        <option value="inherit">Heredar del rol en seleccionados</option>
      </select>
    </div>
  );
};

// Pantalla de confirmación pre-guardado para edición masiva
const BulkConfirmationView = ({
  selectedMembers,
  bulkChanges,
  onCancel,
  onConfirm,
  isSaving
}) => {
  const changesList = Object.entries(bulkChanges).filter(([_, state]) => state !== 'keep');
  const unsupportedChanges = getUnsupportedBulkChanges(bulkChanges);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="rounded-2xl border border-indigo-400/30 bg-indigo-950/40 p-4 md:p-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
            <UsersRound size={22} />
          </div>
          <div>
            <h3 className="text-lg font-black text-white">Revisar y Confirmar Permisos de Seleccionados</h3>
            <p className="text-xs text-indigo-200">
              Verifica los integrantes y las modificaciones antes de aplicarlas a la base de datos.
            </p>
          </div>
        </div>
      </div>

      {/* Alerta de Permisos No Disponibles en el Servidor Actual */}
      {unsupportedChanges.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/40 p-4 md:p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0 mt-0.5">
              <AlertCircle size={20} />
            </div>
            <div className="space-y-1.5 flex-1 min-w-0">
              <h4 className="text-sm font-black text-amber-200">
                Permisos no admitidos en este servidor ({unsupportedChanges.length})
              </h4>
              <p className="text-xs text-amber-100/90 leading-relaxed">
                El servidor backend activo no cuenta con la actualización para procesar los siguientes permisos. Por seguridad, KADOSH no aplicará cambios parciales sin tu consentimiento explícito:
              </p>
              <ul className="list-disc list-inside space-y-1 text-xs text-amber-300 font-bold pt-1">
                {unsupportedChanges.map(([perm]) => (
                  <li key={perm}>
                    {permissionLabel(perm)}: <span className="font-semibold text-amber-200">No disponible hasta actualizar el servidor</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-amber-200/80 pt-1">
                👉 <b>¿Qué debes hacer?</b> Presiona <b>"Volver y Corregir"</b> y cambia estos permisos a <b>"No modificar"</b> para poder aplicar los demás cambios compatibles.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Lista de cuentas afectadas */}
      <div className="rounded-2xl border border-white/10 bg-zinc-950/60 p-4">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
            Integrantes Afectados ({selectedMembers.length})
          </h4>
          <span className="text-[11px] text-zinc-400">Se aplicarán excepciones individuales por UID</span>
        </div>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
          {selectedMembers.map((member) => (
            <div key={member.id} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.03] border border-white/5">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-xs shrink-0">
                {(member.nombre || member.email || '?')[0].toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">{displayName(member)}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-zinc-400 truncate">{member.email}</span>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 shrink-0">
                    {roleLabel(member)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Resumen de cambios */}
      <div className="rounded-2xl border border-white/10 bg-zinc-950/60 p-4">
        <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300 pb-3 border-b border-white/10">
          Resumen de Modificaciones ({changesList.length})
        </h4>
        <div className="mt-3 space-y-3 max-h-72 overflow-y-auto pr-1">
          {changesList.map(([permission, action]) => {
            const actionLabel = action === 'allow' ? 'Permitir a los seleccionados' : action === 'deny' ? 'Denegar a los seleccionados' : 'Heredar del rol en seleccionados';
            const actionColor = action === 'allow' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : action === 'deny' ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-blue-500/20 text-blue-300 border-blue-500/30';

            return (
              <div key={permission} className="p-3 rounded-xl bg-white/[0.02] border border-white/5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{permissionLabel(permission)}</span>
                  <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-md border ${actionColor}`}>
                    {actionLabel}
                  </span>
                </div>
                {/* Comparación por integrante */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px]">
                  {selectedMembers.map((member) => {
                    const prevEffective = hasPermission(member, permission);
                    const nextEffective = action === 'allow' ? true : action === 'deny' ? false : (getRoleDefaults(member, {})[permission] === true);
                    return (
                      <div key={member.id} className="flex items-center justify-between p-1.5 rounded-lg bg-black/20 text-zinc-300">
                        <span className="truncate mr-2 font-medium">{displayName(member)}:</span>
                        <div className="flex items-center gap-1.5 shrink-0 font-bold">
                          <span className={prevEffective ? 'text-emerald-400' : 'text-zinc-500'}>
                            {prevEffective ? 'Permitido' : 'Denegado'}
                          </span>
                          <span className="text-zinc-600">➔</span>
                          <span className={nextEffective ? 'text-emerald-300 underline' : 'text-rose-400 underline'}>
                            {nextEffective ? 'Permitido' : 'Denegado'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Seguridad KADOSH */}
      <div className="flex items-start gap-3 p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs">
        <span className="text-xl shrink-0">👑</span>
        <div className="space-y-1">
          <p className="font-black text-amber-100">Seguridad Garantizada KADOSH</p>
          <p className="text-amber-200/90 leading-relaxed">
            El <b>Dueño Principal</b> nunca es modificado. Los cambios se aplicarán estrictamente a los {selectedMembers.length} integrantes seleccionados como excepciones individuales por UID, sin alterar los roles predeterminados ni afectar a otros usuarios.
          </p>
        </div>
      </div>

      {/* Botones de acción */}
      <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="kp-button-secondary w-full sm:w-auto px-5 py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-2"
        >
          <ArrowLeft size={14} /> Volver y Corregir
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isSaving || unsupportedChanges.length > 0}
          className={`kp-button-primary w-full sm:w-auto px-6 py-2.5 text-xs font-black rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/30 ${
            unsupportedChanges.length > 0 ? 'opacity-50 cursor-not-allowed bg-zinc-800 text-zinc-400 border border-white/10 hover:bg-zinc-800 shadow-none' : ''
          }`}
          title={unsupportedChanges.length > 0 ? 'Corrige los permisos no admitidos antes de aplicar' : undefined}
        >
          {isSaving ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Guardando cambios...</span>
            </>
          ) : unsupportedChanges.length > 0 ? (
            <>
              <AlertCircle size={16} />
              <span>Corrige los permisos no disponibles para continuar</span>
            </>
          ) : (
            <>
              <Check size={16} />
              <span>Confirmar y Aplicar a {selectedMembers.length} Integrantes</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

// Filas para configuración de defaults de roles
const RolePermissionRows = ({ values, onChange }) => (
  <div className="space-y-4">
    {PERMISSION_GROUPS.map((group) => (
      <details key={group.id} className="rounded-xl border border-white/10 bg-zinc-950/45 p-3" open={!group.reserved}>
        <summary className="cursor-pointer list-none text-sm font-black text-white">
          {group.label}
          {group.reserved ? <span className="ml-2 text-[10px] font-bold text-zinc-500">RESERVADO</span> : null}
        </summary>
        <div className="mt-3 space-y-2">
          {group.permissions.map((permission) => (
            <div key={permission} className="grid gap-2 border-t border-white/5 pt-2 sm:grid-cols-[minmax(0,1fr)_145px] sm:items-center">
              <p className="min-w-0 text-xs font-bold text-zinc-200">{permissionLabel(permission)}</p>
              <select
                value={values?.[permission] === true ? 'allow' : 'deny'}
                onChange={(event) => onChange(permission, event.target.value)}
                className="kp-input w-full rounded-lg px-2 py-2 text-xs font-bold"
              >
                <option value="allow">Permitido</option>
                <option value="deny">No permitido</option>
              </select>
            </div>
          ))}
        </div>
      </details>
    ))}
  </div>
);

const PermissionManagementPanel = ({
  currentUser,
  usuarios = [],
  configuredDefaults = {},
  selectedUser,
  initialTab = 'members',
  initialSelectedIds = [],
  onClose
}) => {
  const { notify } = useFeedback();
  const nonOwners = useMemo(() => usuarios.filter((member) => !isOwnerUser(member)), [usuarios]);

  const [tab, setTab] = useState(() => initialTab || (selectedUser ? 'members' : initialSelectedIds?.length ? 'bulk' : 'members'));
  const [activeMember, setActiveMember] = useState(() => selectedUser || nonOwners[0] || null);

  // Estados de rol
  const [role, setRole] = useState('multimedia');
  const [draftDefaults, setDraftDefaults] = useState(() => getRoleDefaults('multimedia', configuredDefaults));
  const [multimediaPresetReady, setMultimediaPresetReady] = useState(false);
  const [isApplyingMultimediaTotal, setIsApplyingMultimediaTotal] = useState(false);

  // Estados individuales
  const [draftOverrides, setDraftOverrides] = useState(() => sanitizeOverrides(activeMember?.permissionOverrides));
  const [isSavingOverrides, setIsSavingOverrides] = useState(false);

  // Estados de edición en grupo
  const [selectedIds, setSelectedIds] = useState(() => Array.isArray(initialSelectedIds) && initialSelectedIds.length > 0 ? [...initialSelectedIds] : []);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRole, setMemberRole] = useState('all');
  const [bulkChanges, setBulkChanges] = useState({}); // Default 'keep' para todos
  const [bulkStep, setBulkStep] = useState('edit'); // 'edit' | 'confirm'
  const [isSavingBulk, setIsSavingBulk] = useState(false);

  // Estados Music AI
  const [musicAISearch, setMusicAISearch] = useState('');
  const [isUpdatingMusicAI, setIsUpdatingMusicAI] = useState(false);

  // Sincronizar activeMember si cambia selectedUser prop
  useEffect(() => {
    if (selectedUser) {
      setActiveMember(selectedUser);
      setDraftOverrides(sanitizeOverrides(selectedUser.permissionOverrides));
    }
  }, [selectedUser]);

  // Actualizar draftOverrides al cambiar activeMember
  useEffect(() => {
    if (activeMember) {
      setDraftOverrides(sanitizeOverrides(activeMember.permissionOverrides));
    }
  }, [activeMember?.id]);

  const targetRole = activeMember?.rol || activeMember?.role || 'musico';
  const inherited = useMemo(() => getRoleDefaults(targetRole, configuredDefaults), [targetRole, configuredDefaults]);

  // Miembros seleccionados activos (excluyendo dueños)
  const activeSelectedMembers = useMemo(
    () => nonOwners.filter((m) => selectedIds.includes(m.id)),
    [nonOwners, selectedIds]
  );
  const activeSelectedIds = useMemo(() => activeSelectedMembers.map((m) => m.id), [activeSelectedMembers]);

  const visibleMembers = useMemo(() => {
    const search = memberSearch.trim().toLowerCase();
    return nonOwners.filter(
      (member) =>
        (memberRole === 'all' || getRoleKey(member) === memberRole) &&
        (!search || `${member.nombre || ''} ${member.email || ''}`.toLowerCase().includes(search))
    );
  }, [memberRole, memberSearch, nonOwners]);

  // Grupos filtrados excluyendo los 4 permisos de Studio que ya están en el Spotlight
  const otherGroups = useMemo(() => {
    return PERMISSION_GROUPS.map((group) => {
      if (group.id !== 'songs') return group;
      return {
        ...group,
        label: 'Otras funciones de Canciones',
        permissions: group.permissions.filter((p) => !SONG_STUDIO_PERMISSIONS.includes(p))
      };
    });
  }, []);

  if (!isOwnerUser(currentUser)) return null;

  // Funciones pestaña roles
  const selectRole = (nextRole) => {
    setRole(nextRole);
    setDraftDefaults(getRoleDefaults(nextRole, configuredDefaults));
    setMultimediaPresetReady(false);
  };
  const updateDefault = (permission, state) => {
    setDraftDefaults((current) => ({ ...current, [permission]: state === 'allow' }));
    setMultimediaPresetReady(false);
  };
  const applyMultimediaPreset = () => {
    setRole('multimedia');
    setDraftDefaults({ ...MULTIMEDIA_COMPLETE_PRESET });
    setMultimediaPresetReady(true);
  };
  const applyMultimediaTotalPackage = async () => {
    const multimediaIds = nonOwners.filter((member) => getRoleKey(member) === 'multimedia').map((member) => member.id).filter(Boolean);
    const confirmation = 'MULTIMEDIA TOTAL\n\nEsto dará al rol Multimedia acceso operativo completo para canciones, setlists, Biblia, prédica, Canva, multimedia, anuncios y todas las salidas. También eliminará las excepciones individuales de los integrantes con rol Multimedia para que no queden permisos antiguos bloqueando la proyección.\n\nNo entrega administración de roles/permisos ni Devocionales reservados.\n\n¿Aplicar ahora?';
    if (!window.confirm(confirmation)) return;
    setIsApplyingMultimediaTotal(true);
    try {
      await updateRolePermissionDefaults({ role: 'multimedia', roleDefaults: MULTIMEDIA_TOTAL_PRESET });
      if (multimediaIds.length) {
        const clearChanges = Object.fromEntries(Object.keys(MULTIMEDIA_TOTAL_PRESET).map((permission) => [permission, null]));
        await bulkUpdateUserPermissionOverrides({ userIds: multimediaIds, changes: clearChanges });
      }
      setRole('multimedia');
      setDraftDefaults({ ...getRoleDefaults('multimedia', {}), ...MULTIMEDIA_TOTAL_PRESET });
      setMultimediaPresetReady(false);
      notify('Multimedia TOTAL aplicado. Rol actualizado y excepciones operativas limpiadas para ' + multimediaIds.length + ' integrante(s).', { type: 'success' });
    } catch (error) {
      console.error(error);
      notify('No se pudo aplicar Multimedia TOTAL. Revisa Functions y vuelve a intentar.', { type: 'error' });
    } finally {
      setIsApplyingMultimediaTotal(false);
    }
  };
  const saveDefaults = async () => {
    if (multimediaPresetReady && !window.confirm('Esto modificará los permisos predeterminados del rol Multimedia. Las excepciones individuales se conservarán.')) return;
    try {
      await updateRolePermissionDefaults({ role, roleDefaults: draftDefaults });
      setMultimediaPresetReady(false);
      notify(`Defaults de ${roleLabel(role)} actualizados.`, { type: 'success' });
    } catch (error) {
      console.error(error);
      notify('No se pudieron guardar los defaults del rol.', { type: 'error' });
    }
  };

  // Funciones pestaña individual
  const updateOverride = (permission, state) => {
    setDraftOverrides((current) => {
      const next = { ...current };
      if (state === 'inherit') delete next[permission];
      else next[permission] = state === 'allow';
      return next;
    });
  };

  const saveOverrides = async () => {
    if (!activeMember || isOwnerUser(activeMember)) return;

    // Validación proactiva: no enviar al servidor permisos no soportados por el backend activo
    const unsupported = getUnsupportedIndividualOverrides(draftOverrides, activeMember?.permissionOverrides);
    if (unsupported.length > 0) {
      notify(`El permiso "${permissionLabel(unsupported[0])}" no está disponible hasta actualizar el servidor. Cámbialo a "Usar permiso del rol" antes de guardar.`, { type: 'error' });
      return;
    }

    setIsSavingOverrides(true);
    try {
      await updateUserPermissionOverrides({
        targetUid: activeMember.id,
        permissionOverrides: draftOverrides
      });
      notify(`Permisos de ${displayName(activeMember)} actualizados exitosamente.`, { type: 'success' });
    } catch (error) {
      console.error(error);
      notify('No se pudieron guardar los permisos individuales. ' + (error?.message || ''), { type: 'error' });
    } finally {
      setIsSavingOverrides(false);
    }
  };

  const resetOverrides = async () => {
    if (!activeMember || isOwnerUser(activeMember) || !window.confirm(`Esto eliminará todas las excepciones individuales de ${displayName(activeMember)}. Volverá a utilizar solo el rol ${roleLabel(targetRole)}.`)) return;
    setIsSavingOverrides(true);
    try {
      await updateUserPermissionOverrides({ targetUid: activeMember.id, permissionOverrides: {} });
      setDraftOverrides({});
      notify('Permisos restaurados al rol exitosamente.', { type: 'success' });
    } catch (error) {
      console.error(error);
      notify('No se pudieron restaurar los permisos.', { type: 'error' });
    } finally {
      setIsSavingOverrides(false);
    }
  };

  // Funciones pestaña bulk
  const toggleMember = (memberId) => {
    setSelectedIds((current) =>
      current.includes(memberId) ? current.filter((id) => id !== memberId) : [...current, memberId]
    );
  };
  const selectVisible = () => setSelectedIds((current) => [...new Set([...current, ...visibleMembers.map((m) => m.id)])]);
  const clearSelection = () => setSelectedIds([]);

  const updateBulkChange = (permission, state) => {
    setBulkChanges((prev) => ({
      ...prev,
      [permission]: state
    }));
  };

  const activeChangesCount = Object.entries(bulkChanges).filter(([_, state]) => state !== 'keep').length;

  const handleProceedToConfirmation = () => {
    if (!activeSelectedIds.length) {
      notify('Selecciona al menos un integrante para aplicar permisos.', { type: 'error' });
      return;
    }
    if (activeChangesCount === 0) {
      notify('No has seleccionado ningún cambio de permisos. Modifica al menos un permiso antes de continuar.', { type: 'error' });
      return;
    }
    setBulkStep('confirm');
  };

  const handleConfirmBulkSave = async () => {
    const changesToApply = Object.entries(bulkChanges).filter(([_, state]) => state !== 'keep');
    if (!activeSelectedIds.length || !changesToApply.length) return;

    // Validación proactiva: bloquear si hay permisos no admitidos por el servidor activo
    const unsupportedChanges = getUnsupportedBulkChanges(bulkChanges);
    if (unsupportedChanges.length > 0) {
      notify(`No se pueden aplicar cambios: el permiso "${permissionLabel(unsupportedChanges[0][0])}" no está disponible hasta actualizar el servidor. Cámbialo a "No modificar".`, { type: 'error' });
      return;
    }

    const transformedChanges = {};
    changesToApply.forEach(([permission, state]) => {
      if (state === 'allow') transformedChanges[permission] = true;
      else if (state === 'deny') transformedChanges[permission] = false;
      else if (state === 'inherit') transformedChanges[permission] = null;
    });

    setIsSavingBulk(true);
    try {
      await bulkUpdateUserPermissionOverrides({
        userIds: activeSelectedIds,
        changes: transformedChanges
      });
      notify(`Permisos aplicados a ${activeSelectedIds.length} integrante(s) exitosamente.`, { type: 'success' });
      setBulkChanges({});
      setBulkStep('edit');
      if (onClose) onClose();
    } catch (error) {
      console.error(error);
      notify('No se pudieron aplicar los permisos seleccionados. ' + (error?.message || ''), { type: 'error' });
    } finally {
      setIsSavingBulk(false);
    }
  };

  // Funciones Music AI
  const handleToggleMusicAIAccess = async (targetMember) => {
    if (!targetMember || isOwnerUser(targetMember)) return;
    const isCurrentlyAuthorized = targetMember.musicAIAccess?.authorized === true;
    const nextAuthorized = !isCurrentlyAuthorized;
    const actionText = nextAuthorized ? 'aprobar el acceso a' : 'revocar el acceso de';
    if (!window.confirm(`¿Confirmas ${actionText} KADOSH Music AI para ${displayName(targetMember)}?`)) return;

    setIsUpdatingMusicAI(true);
    try {
      await setMusicAIAccessCallable({ targetUid: targetMember.id, authorized: nextAuthorized });
      notify(`Acceso a Music AI ${nextAuthorized ? 'aprobado' : 'revocado'} para ${displayName(targetMember)}.`, { type: 'success' });
    } catch (error) {
      console.error(error);
      notify('No se pudo actualizar el acceso a Music AI.', { type: 'error' });
    } finally {
      setIsUpdatingMusicAI(false);
    }
  };

  const musicAIMembers = useMemo(() => {
    const search = musicAISearch.trim().toLowerCase();
    return nonOwners.filter((member) => !search || `${member.nombre || ''} ${member.email || ''}`.toLowerCase().includes(search));
  }, [musicAISearch, nonOwners]);

  const totalMusicAIAuthorized = useMemo(() => {
    return nonOwners.filter((member) => member.musicAIAccess?.authorized === true).length;
  }, [nonOwners]);

  const totalMusicAIRequests = useMemo(() => {
    return usuarios.reduce((sum, member) => sum + (Number(member.musicAIAccess?.requestCount) || 0), 0);
  }, [usuarios]);

  return (
    <section className="space-y-5 rounded-2xl border border-indigo-400/20 bg-indigo-500/5 p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-indigo-300">Equipo · Permisos</p>
          <h2 className="mt-1 text-xl font-black text-white">Administración de permisos</h2>
        </div>
        {onClose ? (
          <button type="button" onClick={onClose} className="kp-button-secondary rounded-xl px-4 py-2 text-xs font-bold">
            Cerrar
          </button>
        ) : null}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-2 border-b border-white/10 pb-3 sm:grid-cols-4">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              if (item.id === 'bulk') setBulkStep('edit');
            }}
            className={`rounded-lg px-3 py-2.5 text-xs font-black uppercase tracking-wide transition-colors ${
              tab === item.id ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/30' : 'bg-zinc-950/45 text-zinc-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: INTEGRANTES (INDIVIDUAL) */}
      {tab === 'members' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-emerald-300">Permisos de</p>
                <h3 className="mt-1 text-lg font-black text-white">{activeMember ? displayName(activeMember) : 'Selecciona un integrante'}</h3>
              </div>
              {nonOwners.length > 1 && (
                <select
                  value={activeMember?.id || ''}
                  onChange={(e) => {
                    const chosen = nonOwners.find((m) => m.id === e.target.value);
                    if (chosen) setActiveMember(chosen);
                  }}
                  className="kp-input text-xs rounded-xl p-2 max-w-xs font-bold"
                >
                  {nonOwners.map((m) => (
                    <option key={m.id} value={m.id}>
                      {displayName(m)} ({roleLabel(m)})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeMember && isOwnerUser(activeMember) ? (
              <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/10 p-3 text-sm font-bold text-amber-100 flex items-center gap-2">
                <span>👑</span> Dueño Principal: Posee acceso total incondicional por diseño. No admite restricciones ni excepciones.
              </p>
            ) : activeMember ? (
              <div className="mt-3 grid gap-2 text-xs text-zinc-400 sm:grid-cols-2">
                <p>Rol actual: <b className="text-white">{roleLabel(targetRole)}</b></p>
                <p>Permisos personalizados: <b className="text-white">{overrideCount(activeMember)}</b></p>
              </div>
            ) : null}
          </div>

          {activeMember && !isOwnerUser(activeMember) ? (
            <>
              {/* SPOTLIGHT: EDICIÓN DE CANCIONES (KADOSH STUDIO) */}
              <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-zinc-950/60 to-purple-950/30 p-4 md:p-5 shadow-lg shadow-indigo-950/20">
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                    <Music size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      🎵 Edición de Canciones (KADOSH Studio)
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        Destacado
                      </span>
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Permisos independientes para letras, acordes, estructura de diapositivas y metadatos.
                    </p>
                  </div>
                </div>
                <div className="mt-3 space-y-2.5">
                  {SONG_STUDIO_PERMISSIONS.map((permission) => (
                    <MemberPermissionItem
                      key={permission}
                      permission={permission}
                      user={activeMember}
                      roleDefaults={inherited}
                      values={draftOverrides}
                      onChange={updateOverride}
                      isSpotlight
                    />
                  ))}
                </div>
              </div>

              {/* RESTO DE GRUPOS DE PERMISOS */}
              <div className="space-y-4">
                {otherGroups.map((group) => (
                  <details key={group.id} className="rounded-xl border border-white/10 bg-zinc-950/45 p-3" open={!group.reserved}>
                    <summary className="cursor-pointer list-none text-sm font-black text-white flex items-center justify-between">
                      <span>{group.label}</span>
                      {group.reserved ? <span className="text-[10px] font-bold text-zinc-500">RESERVADO</span> : null}
                    </summary>
                    <div className="mt-3 space-y-3">
                      {group.permissions.map((permission) => (
                        <MemberPermissionItem
                          key={permission}
                          permission={permission}
                          user={activeMember}
                          roleDefaults={inherited}
                          values={draftOverrides}
                          onChange={updateOverride}
                        />
                      ))}
                    </div>
                  </details>
                ))}
              </div>

              {/* Botones de acción */}
              <div className="grid gap-2 sm:grid-cols-2 pt-2">
                <button
                  type="button"
                  disabled={isSavingOverrides}
                  onClick={saveOverrides}
                  className="kp-button-primary flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold shadow-lg shadow-indigo-500/20"
                >
                  <Save size={16} />
                  {isSavingOverrides ? 'Guardando...' : 'Guardar permisos'}
                </button>
                <button
                  type="button"
                  disabled={isSavingOverrides}
                  onClick={resetOverrides}
                  className="kp-button-secondary flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
                >
                  <RotateCcw size={16} />
                  Restaurar permisos del rol
                </button>
              </div>
            </>
          ) : !activeMember ? (
            <p className="rounded-xl border border-white/10 p-4 text-sm text-zinc-400">
              Abre Permisos desde un integrante para editar solo sus excepciones.
            </p>
          ) : null}
        </div>
      )}

      {/* TAB 2: EDICIÓN MÚLTIPLE (BULK) */}
      {tab === 'bulk' && (
        <div className="space-y-4">
          {bulkStep === 'confirm' ? (
            <BulkConfirmationView
              selectedMembers={activeSelectedMembers}
              bulkChanges={bulkChanges}
              onCancel={() => setBulkStep('edit')}
              onConfirm={handleConfirmBulkSave}
              isSaving={isSavingBulk}
            />
          ) : (
            <>
              {/* Selector de integrantes en grupo */}
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-center gap-2">
                  <UsersRound size={18} className="text-indigo-300" />
                  <h3 className="font-black text-white">Edición Múltiple de Permisos</h3>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Selecciona uno o varios integrantes específicos para aplicarles excepciones individuales por UID simultáneamente. Todos los permisos inician en "No modificar" por seguridad.
                </p>

                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <input
                    value={memberSearch}
                    onChange={(event) => setMemberSearch(event.target.value)}
                    placeholder="Buscar integrante por nombre o correo"
                    className="kp-input rounded-xl p-2.5 text-sm"
                  />
                  <select
                    value={memberRole}
                    onChange={(event) => setMemberRole(event.target.value)}
                    className="kp-input rounded-xl p-2.5 text-sm font-bold"
                  >
                    <option value="all">Todos los roles</option>
                    {ROLE_KEYS.filter((key) => key !== 'dueno').map((key) => (
                      <option key={key} value={key}>
                        {roleLabel(key)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={selectVisible} className="kp-button-secondary rounded-lg px-3 py-2 text-xs font-bold">
                    Seleccionar visibles
                  </button>
                  <button type="button" onClick={clearSelection} className="kp-button-secondary rounded-lg px-3 py-2 text-xs font-bold text-zinc-400 hover:text-white">
                    Limpiar selección
                  </button>
                  <span className="px-2 py-2 text-xs font-black text-indigo-300">
                    {selectedIds.length} integrante(s) seleccionado(s)
                  </span>
                </div>

                <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                  {visibleMembers.map((member) => (
                    <label
                      key={member.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm text-zinc-200 transition-colors ${
                        selectedIds.includes(member.id) ? 'border-indigo-500 bg-indigo-500/10' : 'border-white/10 hover:border-white/20'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(member.id)}
                        onChange={() => toggleMember(member.id)}
                        className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="min-w-0 flex-1 truncate font-bold">{displayName(member)}</span>
                      <span className="text-xs text-zinc-500">{member.email}</span>
                      <span className="text-[10px] font-black uppercase tracking-wide px-2 py-0.5 rounded bg-white/10 text-zinc-300">
                        {roleLabel(member)}
                      </span>
                    </label>
                  ))}
                  {!visibleMembers.length && (
                    <p className="py-4 text-center text-sm text-zinc-500">No hay integrantes disponibles con ese filtro.</p>
                  )}
                </div>
              </div>

              {/* SPOTLIGHT: EDICIÓN DE CANCIONES (KADOSH STUDIO) */}
              <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-zinc-950/60 to-purple-950/30 p-4 md:p-5 shadow-lg shadow-indigo-950/20">
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                    <Music size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      🎵 Edición de Canciones (KADOSH Studio)
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        Destacado
                      </span>
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Permisos independientes para letras, acordes, estructura de diapositivas y metadatos.
                    </p>
                  </div>
                </div>
                <div className="mt-3 space-y-2.5">
                  {SONG_STUDIO_PERMISSIONS.map((permission) => (
                    <BulkPermissionItem
                      key={permission}
                      permission={permission}
                      selectedMembers={activeSelectedMembers}
                      bulkChanges={bulkChanges}
                      onBulkChange={updateBulkChange}
                      isSpotlight
                    />
                  ))}
                </div>
              </div>

              {/* RESTO DE GRUPOS EN BULK */}
              <div className="space-y-4">
                {otherGroups.map((group) => (
                  <details key={group.id} className="rounded-xl border border-white/10 bg-zinc-950/45 p-3" open={!group.reserved}>
                    <summary className="cursor-pointer list-none text-sm font-black text-white flex items-center justify-between">
                      <span>{group.label}</span>
                      {group.reserved ? <span className="text-[10px] font-bold text-zinc-500">RESERVADO</span> : null}
                    </summary>
                    <div className="mt-3 space-y-3">
                      {group.permissions.map((permission) => (
                        <BulkPermissionItem
                          key={permission}
                          permission={permission}
                          selectedMembers={activeSelectedMembers}
                          bulkChanges={bulkChanges}
                          onBulkChange={updateBulkChange}
                        />
                      ))}
                    </div>
                  </details>
                ))}
              </div>

              {/* Botón de revisión pre-guardado */}
              <div className="pt-2">
                <button
                  type="button"
                  disabled={!activeSelectedIds.length || activeChangesCount === 0}
                  onClick={handleProceedToConfirmation}
                  className="kp-button-primary flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-black disabled:opacity-50 shadow-xl shadow-indigo-500/25 active:scale-95 transition-transform"
                >
                  <Save size={16} />
                  <span>
                    Revisar y Guardar Cambios ({activeChangesCount} permiso{activeChangesCount === 1 ? '' : 's'} para {activeSelectedIds.length} integrantes)
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: ROLES */}
      {tab === 'roles' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={18} className="text-indigo-300" />
                  <h3 className="font-black text-white">Permisos predeterminados por rol</h3>
                </div>
                <p className="mt-1 max-w-2xl text-xs text-zinc-400">
                  Los cambios se aplican a integrantes que usan este rol y no tienen una excepción individual.
                </p>
              </div>
              {role === 'multimedia' && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={applyMultimediaPreset} className="kp-button-secondary rounded-xl px-3 py-2 text-xs font-bold">
                    Preset recomendado
                  </button>
                  <button
                    type="button"
                    disabled={isApplyingMultimediaTotal}
                    onClick={applyMultimediaTotalPackage}
                    className="kp-button-primary rounded-xl px-3 py-2 text-xs font-black disabled:opacity-50"
                  >
                    {isApplyingMultimediaTotal ? 'APLICANDO...' : 'MULTIMEDIA TOTAL'}
                  </button>
                </div>
              )}
            </div>
            <label className="mt-4 block text-xs font-bold text-zinc-400">
              Rol a configurar
              <select value={role} onChange={(event) => selectRole(event.target.value)} className="kp-input mt-1 w-full rounded-xl p-2.5 font-bold">
                {ROLE_KEYS.filter((key) => key !== 'dueno').map((key) => (
                  <option key={key} value={key}>
                    {roleLabel(key)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <RolePermissionRows values={draftDefaults} onChange={updateDefault} />
          <button
            type="button"
            onClick={saveDefaults}
            className="kp-button-primary flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
          >
            <Save size={16} /> Guardar defaults de {roleLabel(role)}
          </button>
        </div>
      )}

      {/* TAB 4: MUSIC AI */}
      {tab === 'music-ai' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-violet-500/20 bg-violet-500/10 p-4">
            <div className="flex items-center gap-2">
              <Sparkles size={20} className="text-violet-400" />
              <h3 className="font-black text-white">Gestión de Acceso a KADOSH Music AI</h3>
            </div>
            <p className="mt-1 max-w-2xl text-xs text-zinc-300">
              Autorización expresa del dueño para el uso del transcriptor y preparador de canciones con IA.
              Los usuarios no autorizados o suspendidos tienen el acceso bloqueado tanto en la interfaz como en el backend.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Total Integrantes</p>
                <p className="mt-1 text-lg font-black text-white">{nonOwners.length}</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-400">Autorizados</p>
                <p className="mt-1 text-lg font-black text-emerald-300">{totalMusicAIAuthorized}</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/30 p-3 col-span-2 sm:col-span-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-violet-400">Consultas Totales</p>
                <p className="mt-1 text-lg font-black text-violet-300">{totalMusicAIRequests}</p>
              </div>
            </div>
            <div className="mt-4">
              <input
                value={musicAISearch}
                onChange={(e) => setMusicAISearch(e.target.value)}
                placeholder="Buscar integrante por nombre o correo..."
                className="kp-input w-full rounded-xl p-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            {musicAIMembers.map((member) => {
              const isAuthorized = member.musicAIAccess?.authorized === true;
              const requestCount = member.musicAIAccess?.requestCount || 0;
              const isSuspended = String(member.accountStatus || '').toLowerCase() === 'suspended';

              return (
                <div key={member.id} className="flex flex-col gap-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-bold text-white text-sm">{displayName(member)}</p>
                      <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                        {roleLabel(member)}
                      </span>
                      {isSuspended && (
                        <span className="rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[10px] font-black text-rose-300 uppercase">
                          Suspendido
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">{member.email}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
                      <span className={`inline-flex items-center gap-1 font-bold ${isAuthorized ? 'text-emerald-300' : 'text-zinc-500'}`}>
                        {isAuthorized ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        {isAuthorized ? 'Acceso Autorizado' : 'Sin Autorización'}
                      </span>
                      <span>Consumo: <b className="text-zinc-200">{requestCount}</b> consultas</span>
                      {member.musicAIAccess?.lastUsedAt && (
                        <span className="text-[10px] text-zinc-500">
                          Último uso: {new Date(member.musicAIAccess.lastUsedAt?.seconds ? member.musicAIAccess.lastUsedAt.seconds * 1000 : member.musicAIAccess.lastUsedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={isUpdatingMusicAI}
                      onClick={() => handleToggleMusicAIAccess(member)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-black uppercase transition-colors disabled:opacity-50 ${
                        isAuthorized
                          ? 'border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                          : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                      }`}
                    >
                      {isAuthorized ? 'Revocar acceso' : 'Aprobar acceso'}
                    </button>
                  </div>
                </div>
              );
            })}
            {!musicAIMembers.length && (
              <p className="py-6 text-center text-sm font-semibold text-zinc-500">
                No se encontraron integrantes que coincidan con la búsqueda.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default PermissionManagementPanel;
