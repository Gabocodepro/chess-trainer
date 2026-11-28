import type { User } from '@supabase/supabase-js';
import {
  BookOpen,
  Cloud,
  CloudOff,
  Crown,
  LayoutDashboard,
  Loader2,
  Palette,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import { BOARD_THEMES } from '../lib/boardThemes';
import type { CloudSyncStatus } from '../lib/cloudSync';
import { isSupabaseConfigured } from '../lib/supabase';
import type { AppSettings, BoardTheme } from '../types/chess';

export type ActiveRoute = 'dashboard' | 'courses' | 'course-detail' | 'trainer' | 'pgn-viewer';

interface NavbarProps {
  activeRoute: ActiveRoute;
  dueCount: number;
  settings: AppSettings;
  user: User | null;
  syncStatus: CloudSyncStatus;
  onNavigate: (route: 'dashboard' | 'courses') => void;
  onOpenImporter: () => void;
  onOpenAuth: () => void;
  onToggleMute: () => void;
  onChangeBoardTheme: (theme: BoardTheme) => void;
}

export function Navbar({
  activeRoute,
  dueCount,
  settings,
  user,
  syncStatus,
  onNavigate,
  onOpenImporter,
  onOpenAuth,
  onToggleMute,
  onChangeBoardTheme,
}: NavbarProps) {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0d0f13]/90 backdrop-blur-md">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-950/50 transition-transform group-hover:scale-105">
            <Crown className="h-5 w-5 text-white" strokeWidth={2.3} />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight text-white">ChessRecall</span>
              <span className="hidden rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400 sm:inline-block">
                SRS
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">MoveTrainer & Repertorio</p>
          </div>
        </button>

        {/* Primary Nav */}
        <nav className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-[#141820] p-1">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              activeRoute === 'dashboard'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            <span className="hidden xs:inline sm:inline">Panel</span>
            {dueCount > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[11px] font-bold text-amber-400">
                {dueCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('courses')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              activeRoute === 'courses' || activeRoute === 'course-detail'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span className="hidden xs:inline sm:inline">Cursos</span>
          </button>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAuth}
            title={
              user
                ? `Conectado como ${user.email} (${syncStatus === 'syncing' ? 'Sincronizando...' : 'Sincronizado'})`
                : isSupabaseConfigured
                  ? 'Iniciar sesión para sincronizar en la nube'
                  : 'Configurar sincronización en la nube (Supabase)'
            }
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
              user
                ? syncStatus === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-slate-800 bg-[#151921] text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            {syncStatus === 'syncing' ? (
              <Loader2 className="h-4 w-4 animate-spin text-sky-300" />
            ) : isSupabaseConfigured ? (
              <Cloud className="h-4 w-4" />
            ) : (
              <CloudOff className="h-4 w-4 text-slate-400" />
            )}
            <span className="hidden lg:inline">
              {user ? (syncStatus === 'syncing' ? 'Sincronizando' : 'Nube') : 'Entrar'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenImporter}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white shadow-md shadow-emerald-950/40 transition-all hover:bg-emerald-500 active:scale-[0.98]"
          >
            <Upload className="h-4 w-4" />
            <span className="hidden md:inline">Importar PGN</span>
          </button>

          {/* Board Theme Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
              title="Tema del tablero"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-[#151921] text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <Palette className="h-4 w-4" />
            </button>
            {themeMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setThemeMenuOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-2 w-44 rounded-xl border border-slate-700/80 bg-[#161b24] p-1.5 shadow-2xl">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Tema del tablero
                  </div>
                  {(Object.keys(BOARD_THEMES) as BoardTheme[]).map((themeKey) => {
                    const t = BOARD_THEMES[themeKey];
                    const selected = settings.boardTheme === themeKey;
                    return (
                      <button
                        key={themeKey}
                        type="button"
                        onClick={() => {
                          onChangeBoardTheme(themeKey);
                          setThemeMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors ${
                          selected
                            ? 'bg-emerald-500/15 font-medium text-emerald-300'
                            : 'text-slate-300 hover:bg-slate-800/80'
                        }`}
                      >
                        <span>{t.label}</span>
                        <span className="flex overflow-hidden rounded border border-slate-600/60">
                          <span className="h-3.5 w-3.5" style={{ backgroundColor: t.light }} />
                          <span className="h-3.5 w-3.5" style={{ backgroundColor: t.dark }} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Mute Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            title={settings.muted ? 'Activar sonidos' : 'Silenciar sonidos'}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
              settings.muted
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                : 'border-slate-800 bg-[#151921] text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
