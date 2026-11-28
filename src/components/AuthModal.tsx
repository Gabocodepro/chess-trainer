import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { CloudSyncStatus } from '../lib/cloudSync';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthModalProps {
  user: User | null;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  onSyncNow: () => void;
  onClose: () => void;
}

export function AuthModal({
  user,
  syncStatus,
  syncError,
  onSyncNow,
  onClose,
}: AuthModalProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        onClose();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.session) {
          onClose();
        } else {
          setInfoMsg(
            'Cuenta creada. Revisa tu correo electrónico para confirmar tu cuenta e inicia sesión.'
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al autenticar.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    setBusy(true);
    await supabase.auth.signOut();
    setBusy(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/80 bg-[#141821] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              {isSupabaseConfigured ? <Cloud className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Sincronización en la Nube</h2>
              <p className="text-xs text-slate-400">Supabase (PostgreSQL) · PC, tablet y móvil</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {!isSupabaseConfigured ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200">
                <p className="font-bold text-amber-300">Faltan las variables de Supabase</p>
                <p className="mt-1.5">
                  La app está funcionando en <strong>modo local (IndexedDB)</strong>. Para activar
                  la sincronización en la nube:
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-amber-100/90">
                  <li>
                    Crea un proyecto gratuito en <strong>supabase.com</strong>.
                  </li>
                  <li>
                    Ejecuta el archivo <code className="rounded bg-black/30 px-1">supabase/schema.sql</code> en el SQL Editor.
                  </li>
                  <li>
                    Configura <code className="rounded bg-black/30 px-1">VITE_SUPABASE_URL</code> y{' '}
                    <code className="rounded bg-black/30 px-1">VITE_SUPABASE_ANON_KEY</code> en{' '}
                    <code className="rounded bg-black/30 px-1">.env.local</code> y en Vercel.
                  </li>
                </ol>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-slate-800 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Entendido
              </button>
            </div>
          ) : user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-[#0e1219] p-4">
                <div className="text-xs text-slate-400">Sesión iniciada como</div>
                <div className="mt-0.5 truncate text-sm font-bold text-white">{user.email}</div>

                <div className="mt-3 flex items-center gap-2 text-xs">
                  {syncStatus === 'syncing' ? (
                    <span className="inline-flex items-center gap-1.5 text-sky-300">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Sincronizando con Supabase...
                    </span>
                  ) : syncStatus === 'error' ? (
                    <span className="inline-flex items-center gap-1.5 text-rose-400">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {syncError || 'Error al sincronizar'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Tus cursos y progreso SRS están sincronizados
                    </span>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={onSyncNow}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  Sincronizar ahora
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-rose-500/40 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Salir
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#0e1219] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                    authMode === 'login'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                    authMode === 'signup'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full rounded-xl border border-slate-700 bg-[#0e1117] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl border border-slate-700 bg-[#0e1117] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {authMode === 'login' ? 'Entrar y sincronizar' : 'Registrarme'}
              </button>

              <p className="text-center text-[11px] text-slate-500">
                Al iniciar sesión por primera vez, tus cursos locales se subirán automáticamente a
                tu cuenta.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
