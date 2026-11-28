import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { CourseDetail, type PgnViewerLaunchConfig } from './components/CourseDetail';
import { CourseList } from './components/CourseList';
import { Dashboard } from './components/Dashboard';
import { LoginScreen } from './components/LoginScreen';
import { MoveTrainer } from './components/MoveTrainer';
import { Navbar, type ActiveRoute } from './components/Navbar';
import { PgnImporterModal } from './components/PgnImporterModal';
import { PgnViewerModal } from './components/PgnViewerModal';
import {
  fetchCloudDatabase,
  formatSupabaseError,
  pushCloudDatabase,
  type CloudSyncStatus,
} from './lib/cloudSync';
import type { ParsedChapterDraft } from './lib/pgnParser';
import { soundEngine } from './lib/sound';
import {
  applyLearnCompletion,
  applyReviewCompletion,
  getLineSrs,
  isLineDue,
  withUpdatedLineSrs,
} from './lib/srs';
import {
  buildCourseEntities,
  clearLocalDatabase,
  createEmptyDatabase,
  createSeededDatabase,
  loadDatabase,
  saveDatabase,
} from './lib/storage';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  AppDatabase,
  BoardTheme,
  PlayerColor,
  ReviewHistoryEntry,
  TrainingSessionConfig,
} from './types/chess';

export function App() {
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [route, setRoute] = useState<ActiveRoute>('dashboard');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<TrainingSessionConfig | null>(null);
  const [activeViewer, setActiveViewer] = useState<PgnViewerLaunchConfig | null>(null);
  const [importerOpen, setImporterOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(
    isSupabaseConfigured ? 'idle' : 'offline'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSessionAccuracy, setLastSessionAccuracy] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const latestDbRef = useRef<AppDatabase | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const userRef = useRef<User | null>(null);
  const activeLoadedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    latestDbRef.current = db;
  }, [db]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3400);
  }, []);

  const syncToCloudNow = useCallback(
    async (targetUser: User, targetDb: AppDatabase) => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await pushCloudDatabase(targetUser.id, targetDb);
        setSyncStatus('synced');
      } catch (err) {
        const msg = formatSupabaseError(err);
        console.error('[ChessRecall CloudSync Error]', err);
        setSyncStatus('error');
        setSyncError(msg);
        showToast(`Error nube: ${msg}`);
      }
    },
    [showToast]
  );

  const scheduleCloudPush = useCallback(
    (nextDb: AppDatabase) => {
      const activeUser = userRef.current;
      if (!activeUser || !isSupabaseConfigured) return;
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      setSyncStatus('syncing');
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        void syncToCloudNow(activeUser, nextDb);
      }, 250);
    },
    [syncToCloudNow]
  );

  // Offline-only fallback when Supabase is NOT configured
  useEffect(() => {
    if (isSupabaseConfigured) return;
    let active = true;
    void loadDatabase().then((loaded) => {
      if (!active) return;
      soundEngine.setMuted(loaded.settings.muted);
      latestDbRef.current = loaded;
      setDb(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  // Supabase Auth lifecycle: strictly isolate per-user data and clear any previous local cache
  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const handleAuthUser = async (signedInUser: User | null) => {
      if (!active) return;

      if (!signedInUser) {
        // Signed out -> wipe any cached local data & reset UI to Login screen
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        activeLoadedUserIdRef.current = null;
        setUser(null);
        userRef.current = null;
        setDb(null);
        latestDbRef.current = null;
        setRoute('dashboard');
        setSelectedCourseId(null);
        setActiveSession(null);
        setActiveViewer(null);
        setSyncStatus('idle');
        setSyncError(null);
        await clearLocalDatabase();
        if (active) setAuthLoading(false);
        return;
      }

      // Avoid duplicate reloads when both getSession and onAuthStateChange fire for the same user
      if (activeLoadedUserIdRef.current === signedInUser.id && latestDbRef.current) {
        setUser(signedInUser);
        userRef.current = signedInUser;
        setAuthLoading(false);
        return;
      }

      // Wipe any stale cache from a previous user before loading this user's cloud data
      await clearLocalDatabase();
      if (!active) return;

      activeLoadedUserIdRef.current = signedInUser.id;
      setUser(signedInUser);
      userRef.current = signedInUser;
      setDb(null);
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const cloudDb = await fetchCloudDatabase(signedInUser.id);
        if (!active) return;

        if (cloudDb) {
          soundEngine.setMuted(cloudDb.settings.muted);
          latestDbRef.current = cloudDb;
          setDb(cloudDb);
          setSyncStatus('synced');
        } else {
          // Brand-new account -> start completely clean (only this user's future courses)
          const emptyDb = createEmptyDatabase();
          soundEngine.setMuted(emptyDb.settings.muted);
          latestDbRef.current = emptyDb;
          setDb(emptyDb);
          await pushCloudDatabase(signedInUser.id, emptyDb);
          if (!active) return;
          setSyncStatus('synced');
        }
      } catch (err) {
        if (!active) return;
        const msg = formatSupabaseError(err);
        console.error('[ChessRecall CloudLoad Error]', err);
        const emptyFallback = createEmptyDatabase();
        latestDbRef.current = emptyFallback;
        setDb(emptyFallback);
        setSyncStatus('error');
        setSyncError(msg);
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    void supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => {
      void handleAuthUser(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      void handleAuthUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Helper to update and persist database atomically (Supabase when signed in, IndexedDB only offline)
  const updateDb = useCallback(
    (updater: (prev: AppDatabase) => AppDatabase) => {
      setDb((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        latestDbRef.current = next;
        if (isSupabaseConfigured) {
          scheduleCloudPush(next);
        } else {
          void saveDatabase(next);
        }
        return next;
      });
    },
    [scheduleCloudPush]
  );

  const handleToggleMute = useCallback(() => {
    updateDb((prev) => {
      const nextMuted = !prev.settings.muted;
      soundEngine.setMuted(nextMuted);
      return {
        ...prev,
        settings: { ...prev.settings, muted: nextMuted },
      };
    });
  }, [updateDb]);

  const handleChangeBoardTheme = useCallback(
    (boardTheme: BoardTheme) => {
      updateDb((prev) => ({
        ...prev,
        settings: { ...prev.settings, boardTheme },
      }));
    },
    [updateDb]
  );

  const handleChangeBoardSize = useCallback(
    (boardSizePx: number) => {
      updateDb((prev) => ({
        ...prev,
        settings: { ...prev.settings, boardSizePx },
      }));
    },
    [updateDb]
  );

  const handleImportCourse = useCallback(
    (payload: {
      title: string;
      description: string;
      color: PlayerColor;
      chapters: ParsedChapterDraft[];
    }) => {
      const { course, chapters, lines } = buildCourseEntities({
        title: payload.title,
        description: payload.description,
        color: payload.color,
        parsedChapters: payload.chapters,
      });

      updateDb((prev) => {
        const nextCourses = { ...prev.courses, [course.id]: course };
        const nextChapters = { ...prev.chapters };
        const nextLines = { ...prev.lines };
        for (const ch of chapters) nextChapters[ch.id] = ch;
        for (const l of lines) nextLines[l.id] = l;
        return {
          ...prev,
          courses: nextCourses,
          chapters: nextChapters,
          lines: nextLines,
        };
      });

      setImporterOpen(false);
      setSelectedCourseId(course.id);
      setRoute('course-detail');
      showToast(
        `Curso "${course.title}" importado (${chapters.length} capítulos, ${lines.length} líneas).`
      );
    },
    [showToast, updateDb]
  );

  const handleDeleteCourse = useCallback(
    (courseId: string) => {
      updateDb((prev) => {
        const course = prev.courses[courseId];
        if (!course) return prev;

        const nextCourses = { ...prev.courses };
        delete nextCourses[courseId];

        const nextChapters = { ...prev.chapters };
        const nextLines = { ...prev.lines };

        for (const chId of course.chapterIds) {
          const ch = nextChapters[chId];
          if (ch) {
            for (const lineId of ch.lineIds) {
              delete nextLines[lineId];
            }
            delete nextChapters[chId];
          }
        }

        return {
          ...prev,
          courses: nextCourses,
          chapters: nextChapters,
          lines: nextLines,
        };
      });

      if (selectedCourseId === courseId) {
        setSelectedCourseId(null);
        setRoute('courses');
      }
      showToast('Curso eliminado correctamente.');
    },
    [selectedCourseId, showToast, updateDb]
  );

  const handleDeleteLine = useCallback(
    (lineId: string) => {
      updateDb((prev) => {
        const line = prev.lines[lineId];
        if (!line) return prev;

        const nextLines = { ...prev.lines };
        delete nextLines[lineId];

        const nextChapters = { ...prev.chapters };
        const nextCourses = { ...prev.courses };
        const chapter = nextChapters[line.chapterId];

        if (chapter) {
          const remainingLineIds = chapter.lineIds.filter((id) => id !== lineId);
          if (remainingLineIds.length === 0) {
            delete nextChapters[chapter.id];
            const course = nextCourses[chapter.courseId];
            if (course) {
              nextCourses[course.id] = {
                ...course,
                chapterIds: course.chapterIds.filter((id) => id !== chapter.id),
              };
            }
          } else {
            nextChapters[chapter.id] = {
              ...chapter,
              lineIds: remainingLineIds,
            };
          }
        }

        return {
          ...prev,
          courses: nextCourses,
          chapters: nextChapters,
          lines: nextLines,
        };
      });
      showToast('Línea eliminada del capítulo.');
    },
    [showToast, updateDb]
  );

  const handleDeleteSubVariation = useCallback(
    (chapterId: string, subVariationId: string) => {
      updateDb((prev) => {
        const chapter = prev.chapters[chapterId];
        if (!chapter || !chapter.subVariations) return prev;
        return {
          ...prev,
          chapters: {
            ...prev.chapters,
            [chapterId]: {
              ...chapter,
              subVariations: chapter.subVariations.filter((s) => s.id !== subVariationId),
            },
          },
        };
      });
      showToast('Subvariante eliminada.');
    },
    [showToast, updateDb]
  );

  const handleChangeCourseColor = useCallback(
    (courseId: string, nextColor: PlayerColor) => {
      updateDb((prev) => {
        const course = prev.courses[courseId];
        if (!course || course.color === nextColor) return prev;
        const prevColor = course.color;

        const nextLines = { ...prev.lines };
        for (const chId of course.chapterIds) {
          const ch = prev.chapters[chId];
          if (!ch) continue;
          for (const lineId of ch.lineIds) {
            const line = nextLines[lineId];
            if (!line) continue;
            const whiteSrs = getLineSrs(line, 'white', prevColor);
            const blackSrs = getLineSrs(line, 'black', prevColor);
            const srsByColor = { white: whiteSrs, black: blackSrs };
            nextLines[lineId] = {
              ...line,
              srs: srsByColor[nextColor],
              srsByColor,
            };
          }
        }

        return {
          ...prev,
          courses: {
            ...prev.courses,
            [courseId]: { ...course, color: nextColor },
          },
          lines: nextLines,
        };
      });
      showToast(
        `Curso configurado para entrenar con ${nextColor === 'white' ? 'Blancas (♔)' : 'Negras (♚)'}.`
      );
    },
    [showToast, updateDb]
  );

  const startSession = useCallback(
    (
      mode: 'learn' | 'review',
      lineIds: string[],
      title: string,
      sourceCourseId?: string,
      trainAsColor?: PlayerColor
    ) => {
      if (lineIds.length === 0) {
        showToast('No hay líneas disponibles para iniciar esta sesión.');
        return;
      }
      setActiveSession({ mode, lineIds, title, sourceCourseId, trainAsColor });
      setRoute('trainer');
    },
    [showToast]
  );

  const handleStartDueReview = useCallback(
    (side: 'all' | PlayerColor = 'all') => {
      if (!db) return;
      const now = Date.now();
      const dueIds = Object.values(db.lines)
        .filter((l) => {
          const course = db.courses[l.courseId];
          if (!course) return false;
          if (side !== 'all' && course.color !== side) return false;
          return isLineDue(l, now, course.color, course.color);
        })
        .sort((a, b) => {
          const aColor = db.courses[a.courseId]?.color ?? 'white';
          const bColor = db.courses[b.courseId]?.color ?? 'white';
          const aNext = getLineSrs(a, aColor, aColor).nextReviewAt ?? 0;
          const bNext = getLineSrs(b, bColor, bColor).nextReviewAt ?? 0;
          return aNext - bNext;
        })
        .map((l) => l.id);

      const label =
        side === 'black'
          ? 'Repaso SRS — Negras'
          : side === 'white'
            ? 'Repaso SRS — Blancas'
            : 'Repaso diario SRS';

      startSession('review', dueIds, label, undefined, side === 'all' ? undefined : side);
    },
    [db, startSession]
  );

  const handleStartLearnNew = useCallback(
    (side: 'all' | PlayerColor = 'all') => {
      if (!db) return;
      const newIds = Object.values(db.lines)
        .filter((l) => {
          const course = db.courses[l.courseId];
          if (!course) return false;
          if (side !== 'all' && course.color !== side) return false;
          return getLineSrs(l, course.color, course.color).status === 'new';
        })
        .map((l) => l.id);

      const label =
        side === 'black'
          ? 'Aprender nuevas líneas — Negras'
          : side === 'white'
            ? 'Aprender nuevas líneas — Blancas'
            : 'Aprender nuevas líneas';

      startSession('learn', newIds, label, undefined, side === 'all' ? undefined : side);
    },
    [db, startSession]
  );

  const getCourseLineIds = useCallback(
    (courseId: string) => {
      if (!db) return [];
      const course = db.courses[courseId];
      if (!course) return [];
      const ids: string[] = [];
      for (const chId of course.chapterIds) {
        const ch = db.chapters[chId];
        if (ch) ids.push(...ch.lineIds);
      }
      return ids;
    },
    [db]
  );

  const handleStartCourseReview = useCallback(
    (courseId: string, forceAll = false) => {
      if (!db) return;
      const course = db.courses[courseId];
      if (!course) return;
      const now = Date.now();
      const allIds = getCourseLineIds(courseId);
      const targetIds = forceAll
        ? allIds
        : allIds.filter((id) => {
            const line = db.lines[id];
            return line && isLineDue(line, now, course.color, course.color);
          });

      startSession(
        'review',
        targetIds.length > 0 ? targetIds : allIds,
        `Repaso (${course.color === 'white' ? 'Blancas' : 'Negras'}): ${course.title}`,
        courseId,
        course.color
      );
    },
    [db, getCourseLineIds, startSession]
  );

  const handleStartCourseLearn = useCallback(
    (courseId: string) => {
      if (!db) return;
      const course = db.courses[courseId];
      if (!course) return;
      const allIds = getCourseLineIds(courseId);
      const newIds = allIds.filter((id) => {
        const line = db.lines[id];
        return line && getLineSrs(line, course.color, course.color).status === 'new';
      });

      startSession(
        'learn',
        newIds.length > 0 ? newIds : allIds,
        `Aprender (${course.color === 'white' ? 'Blancas' : 'Negras'}): ${course.title}`,
        courseId,
        course.color
      );
    },
    [db, getCourseLineIds, startSession]
  );

  const handleCompleteLearn = useCallback(
    (lineId: string, side: PlayerColor) => {
      if (!db || !db.lines[lineId]) return { intervalHours: 4 };
      const line = db.lines[lineId];
      const courseColor = db.courses[line.courseId]?.color ?? 'white';
      const currentSrs = getLineSrs(line, side, courseColor);
      const { nextSrs, intervalHours } = applyLearnCompletion(currentSrs);

      const entry: ReviewHistoryEntry = {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        lineId,
        courseId: line.courseId,
        color: side,
        timestamp: Date.now(),
        mode: 'learn',
        mistakes: 0,
        usedReveal: false,
        movesPlayed: line.moves.length,
        passed: true,
      };

      updateDb((prev) => {
        const existing = prev.lines[lineId];
        if (!existing) return prev;
        const activeCourseColor = prev.courses[existing.courseId]?.color ?? 'white';
        return {
          ...prev,
          lines: {
            ...prev.lines,
            [lineId]: withUpdatedLineSrs(existing, side, nextSrs, activeCourseColor),
          },
          history: [entry, ...prev.history].slice(0, 500),
        };
      });

      return { intervalHours };
    },
    [db, updateDb]
  );

  const handleCompleteReview = useCallback(
    (
      lineId: string,
      side: PlayerColor,
      outcome: {
        mistakes: number;
        usedReveal: boolean;
        usedHint: boolean;
        userMovesCount: number;
      }
    ) => {
      if (!db || !db.lines[lineId]) {
        return { passed: true, nextIntervalHours: 24, shouldRequeue: false };
      }
      const line = db.lines[lineId];
      const courseColor = db.courses[line.courseId]?.color ?? 'white';
      const currentSrs = getLineSrs(line, side, courseColor);
      const result = applyReviewCompletion(currentSrs, outcome);

      const entry: ReviewHistoryEntry = {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        lineId,
        courseId: line.courseId,
        color: side,
        timestamp: Date.now(),
        mode: 'review',
        mistakes: outcome.mistakes,
        usedReveal: outcome.usedReveal,
        movesPlayed: outcome.userMovesCount,
        passed: result.passed,
      };

      updateDb((prev) => {
        const existing = prev.lines[lineId];
        if (!existing) return prev;
        const activeCourseColor = prev.courses[existing.courseId]?.color ?? 'white';
        return {
          ...prev,
          lines: {
            ...prev.lines,
            [lineId]: withUpdatedLineSrs(existing, side, result.nextSrs, activeCourseColor),
          },
          history: [entry, ...prev.history].slice(0, 500),
        };
      });

      return {
        passed: result.passed,
        nextIntervalHours: result.nextIntervalHours,
        shouldRequeue: result.shouldRequeue,
      };
    },
    [db, updateDb]
  );

  const handleExportBackup = useCallback(() => {
    if (!db) return;
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chessrecall-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Copia de seguridad descargada.');
  }, [db, showToast]);

  const handleImportBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as AppDatabase;
        if (!parsed || typeof parsed.courses !== 'object' || typeof parsed.lines !== 'object') {
          throw new Error('Formato inválido');
        }
        const hydrated: AppDatabase = {
          ...parsed,
          seeded: true,
        };
        latestDbRef.current = hydrated;
        setDb(hydrated);
        if (isSupabaseConfigured) {
          scheduleCloudPush(hydrated);
        } else {
          await saveDatabase(hydrated);
        }
        soundEngine.setMuted(Boolean(hydrated.settings?.muted));
        setRoute('courses');
        showToast('Copia de seguridad restaurada correctamente.');
      } catch {
        showToast('No se pudo leer el archivo de respaldo JSON.');
      }
    },
    [scheduleCloudPush, showToast]
  );

  const handleResetSamples = useCallback(() => {
    const seeded = createSeededDatabase();
    latestDbRef.current = seeded;
    setDb(seeded);
    if (isSupabaseConfigured) {
      scheduleCloudPush(seeded);
    } else {
      void saveDatabase(seeded);
    }
    showToast('Cursos de ejemplo cargados.');
  }, [scheduleCloudPush, showToast]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0d0f13] text-slate-300">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
        <p className="text-sm font-medium">Verificando sesión...</p>
      </div>
    );
  }

  // Require login when Supabase cloud auth is active so each user sees ONLY their own data
  if (isSupabaseConfigured && !user) {
    return <LoginScreen />;
  }

  if (!db) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0d0f13] text-slate-300">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
        <p className="text-sm font-medium">Cargando tus cursos y progreso SRS...</p>
      </div>
    );
  }

  const now = Date.now();
  const dueCount = Object.values(db.lines).filter((l) => isLineDue(l, now)).length;
  const selectedCourse = selectedCourseId ? db.courses[selectedCourseId] : undefined;

  return (
    <div className="min-h-screen bg-[#0d0f13] text-slate-100">
      <Navbar
        activeRoute={route}
        dueCount={dueCount}
        settings={db.settings}
        user={user}
        syncStatus={syncStatus}
        onNavigate={(target) => {
          setActiveSession(null);
          setActiveViewer(null);
          setRoute(target);
        }}
        onOpenImporter={() => setImporterOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onToggleMute={handleToggleMute}
        onChangeBoardTheme={handleChangeBoardTheme}
      />

      <main className="pb-12">
        {route === 'dashboard' && (
          <Dashboard
            db={db}
            lastSessionAccuracy={lastSessionAccuracy}
            onStartDueReview={handleStartDueReview}
            onStartLearnNew={handleStartLearnNew}
            onOpenCourse={(courseId) => {
              setSelectedCourseId(courseId);
              setRoute('course-detail');
            }}
            onStartCourseReview={(courseId) => handleStartCourseReview(courseId, false)}
            onStartCourseLearn={handleStartCourseLearn}
            onOpenImporter={() => setImporterOpen(true)}
            onViewAllCourses={() => setRoute('courses')}
          />
        )}

        {route === 'courses' && (
          <CourseList
            db={db}
            onOpenCourse={(courseId) => {
              setSelectedCourseId(courseId);
              setRoute('course-detail');
            }}
            onStartCourseReview={handleStartCourseReview}
            onStartCourseLearn={handleStartCourseLearn}
            onDeleteCourse={handleDeleteCourse}
            onOpenImporter={() => setImporterOpen(true)}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetSamples={handleResetSamples}
          />
        )}

        {route === 'course-detail' && selectedCourse && (
          <CourseDetail
            db={db}
            course={selectedCourse}
            onBack={() => setRoute('courses')}
            onChangeCourseColor={handleChangeCourseColor}
            onDeleteLine={handleDeleteLine}
            onDeleteSubVariation={handleDeleteSubVariation}
            onOpenPgnViewer={(config) => {
              setActiveViewer(config);
              setRoute('pgn-viewer');
            }}
            onStartSession={(mode, lineIds, title, trainAsColor) =>
              startSession(mode, lineIds, title, selectedCourse.id, trainAsColor)
            }
          />
        )}

        {route === 'pgn-viewer' && activeViewer && (
          <PgnViewerModal
            title={activeViewer.chapter.title}
            subtitle={activeViewer.subtitle}
            isSubVariationMode={activeViewer.isSubVariationMode}
            boardColor={activeViewer.boardColor}
            settings={db.settings}
            moveTree={activeViewer.chapter.moveTree}
            fallbackStartFen={activeViewer.chapter.startFen}
            fallbackIntroComment={activeViewer.chapter.introComment}
            fallbackLines={activeViewer.lines}
            fallbackSubVariations={activeViewer.chapter.subVariations}
            initialFocusMoves={activeViewer.focusMoves}
            initialFocusPly={activeViewer.focusPly}
            onChangeBoardSize={handleChangeBoardSize}
            onClose={() => {
              setActiveViewer(null);
              setRoute(selectedCourseId ? 'course-detail' : 'courses');
            }}
          />
        )}

        {route === 'trainer' && activeSession && (
          <MoveTrainer
            db={db}
            session={activeSession}
            settings={db.settings}
            onExit={(acc) => {
              if (acc !== null) setLastSessionAccuracy(acc);
              const backCourse = activeSession.sourceCourseId;
              setActiveSession(null);
              if (backCourse && db.courses[backCourse]) {
                setSelectedCourseId(backCourse);
                setRoute('course-detail');
              } else {
                setRoute('dashboard');
              }
            }}
            onToggleMute={handleToggleMute}
            onChangeBoardSize={handleChangeBoardSize}
            onCompleteLearn={handleCompleteLearn}
            onCompleteReview={handleCompleteReview}
          />
        )}
      </main>

      {importerOpen && (
        <PgnImporterModal
          onClose={() => setImporterOpen(false)}
          onImport={handleImportCourse}
        />
      )}

      {authModalOpen && (
        <AuthModal
          user={user}
          syncStatus={syncStatus}
          syncError={syncError}
          onSyncNow={() => {
            if (user && db) {
              void syncToCloudNow(user, db);
            }
          }}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {/* Floating Toast */}
      {toast && (
        <div className="fixed right-4 bottom-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-[#151b26] px-4 py-3 text-xs font-semibold text-emerald-200 shadow-2xl">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
