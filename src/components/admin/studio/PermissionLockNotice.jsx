import { Lock, ShieldAlert } from 'lucide-react';

/**
 * Banner de advertencia visual para pasos o secciones de KADOSH Studio y EditSong
 * bloqueados por permisos granulares (RBAC / ABAC).
 */
const PermissionLockNotice = ({
  title = 'Modo Solo Lectura',
  message = 'No dispones de los permisos necesarios para realizar cambios en esta sección.',
  badge = '🔒 Solo lectura',
  compact = false,
  className = ''
}) => {
  if (compact) {
    return (
      <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-semibold ${className}`}>
        <Lock size={13} className="shrink-0 text-amber-400" />
        <span className="truncate">{message}</span>
        {badge && (
          <span className="ml-auto text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 shrink-0">
            {badge}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`relative overflow-hidden rounded-2xl border border-amber-500/25 bg-gradient-to-r from-amber-500/10 via-zinc-900/90 to-zinc-900/95 p-4 text-zinc-200 shadow-lg backdrop-blur-md ${className}`}
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400 shadow-sm">
          <Lock size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-300">
              {title}
            </h4>
            {badge && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                {badge}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-medium leading-relaxed text-zinc-300">
            {message}
          </p>
        </div>
      </div>
    </div>
  );
};

export default PermissionLockNotice;
