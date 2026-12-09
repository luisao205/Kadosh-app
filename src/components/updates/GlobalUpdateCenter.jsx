import { useEffect, useState } from 'react';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { RefreshCw, X } from 'lucide-react';
import { db } from '../../config/firebase';
import { isOwner } from '../../utils/rolePermissions';
import UpdateCenter from '../admin/UpdateCenter';

const GlobalUpdateCenter = () => {
  const [user, setUser] = useState(null);
  const [pathname, setPathname] = useState(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));
  const [open, setOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('updates') === '1';
  });

  useEffect(() => {
    const updatePath = () => {
      if (typeof window !== 'undefined') setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', updatePath);
    const interval = setInterval(updatePath, 500);
    return () => {
      window.removeEventListener('popstate', updatePath);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => onAuthStateChanged(getAuth(), async (firebaseUser) => {
    if (!firebaseUser) {
      setUser(null);
      return;
    }
    try {
      const snapshot = await getDoc(doc(db, 'usuarios', firebaseUser.uid));
      setUser({ uid: firebaseUser.uid, email: firebaseUser.email, ...(snapshot.exists() ? snapshot.data() : {}) });
    } catch (error) {
      console.warn('No se pudo cargar el perfil para actualizaciones:', error);
      setUser({ uid: firebaseUser.uid, email: firebaseUser.email });
    }
  }), []);

  const close = () => {
    setOpen(false);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('updates')) return;
    url.searchParams.delete('updates');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  };

  const isHome = pathname === '/' || pathname === '';
  if (!user || !isOwner(user) || !isHome) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-[80] flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/20 bg-zinc-900/95 text-cyan-300 shadow-2xl shadow-black/40 backdrop-blur hover:bg-zinc-800"
        aria-label="Abrir publicación de actualizaciones"
        title="Publicación de actualizaciones"
      >
        <RefreshCw size={19} />
      </button>

      {open && (
        <div className="fixed inset-0 z-[120] overflow-y-auto bg-black/75 p-4 backdrop-blur-sm md:p-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={close} className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white" aria-label="Cerrar publicación de actualizaciones">
                <X size={20} />
              </button>
            </div>
            <UpdateCenter user={user} />
          </div>
        </div>
      )}
    </>
  );
};

export default GlobalUpdateCenter;
