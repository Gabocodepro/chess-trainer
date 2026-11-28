import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Play,
  Sparkles,
  Target,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { getLineSrs, getMasteryPercent, isLineDue, isLineLearned } from '../lib/srs';
import type { AppDatabase, Course, PlayerColor, TrainableLine } from '../types/chess';

type SideFilter = 'all' | PlayerColor;

interface DashboardProps {
  db: AppDatabase;
  lastSessionAccuracy: number | null;
  onStartDueReview: (side: SideFilter) => void;
  onStartLearnNew: (side: SideFilter) => void;
  onOpenCourse: (courseId: string) => void;
  onStartCourseReview: (courseId: string) => void;
  onStartCourseLearn: (courseId: string) => void;
  onOpenImporter: () => void;
  onViewAllCourses: () => void;
}

export function Dashboard({
  db,
  lastSessionAccuracy,
  onStartDueReview,
  onStartLearnNew,
  onOpenCourse,
  onStartCourseReview,
  onStartCourseLearn,
  onOpenImporter,
  onViewAllCourses,
}: DashboardProps) {
  const [sideFilter, setSideFilter] = useState<SideFilter>('all');

  const now = Date.now();
  const allCoursesSorted = Object.values(db.courses).sort((a, b) => b.createdAt - a.createdAt);
  const allCourses =
    sideFilter === 'all'
      ? allCoursesSorted
      : allCoursesSorted.filter((c) => c.color === sideFilter);

  const getCourseLines = (course: Course): TrainableLine[] => {
    const ids: string[] = [];
    for (const chId of course.chapterIds) {
      const ch = db.chapters[chId];
      if (ch) ids.push(...ch.lineIds);
    }
    return ids.map((id) => db.lines[id]).filter(Boolean);
  };

  // Count due lines per color for quick badges
  const whiteDueCount = allCoursesSorted
    .filter((c) => c.color === 'white')
    .flatMap(getCourseLines)
    .filter((l) => isLineDue(l, now, 'white', 'white')).length;

  const blackDueCount = allCoursesSorted
    .filter((c) => c.color === 'black')
    .flatMap(getCourseLines)
    .filter((l) => isLineDue(l, now, 'black', 'black')).length;

  const scopedLines = allCourses.flatMap((c) =>
    getCourseLines(c).map((line) => ({ line, color: c.color }))
  );

  const dueLines = scopedLines.filter(({ line, color }) => isLineDue(line, now, color, color));
  const learnedLines = scopedLines.filter(({ line, color }) => isLineLearned(line, color, color));
  const newLines = scopedLines.filter(
    ({ line, color }) => getLineSrs(line, color, color).status === 'new'
  );
  const masteredLines = scopedLines.filter(
    ({ line, color }) => getLineSrs(line, color, color).status === 'mastered'
  );

  // Compute global accuracy across scoped lines
  const totalCorrect = scopedLines.reduce(
    (acc, { line, color }) => acc + getLineSrs(line, color, color).correctMoves,
    0
  );
  const totalAttempts = scopedLines.reduce(
    (acc, { line, color }) => acc + getLineSrs(line, color, color).totalMoveAttempts,
    0
  );
  const globalAccuracy =
    totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;
  const displayAccuracy = sideFilter === 'all' ? (lastSessionAccuracy ?? globalAccuracy) : globalAccuracy;

  const learnedPct =
    scopedLines.length > 0 ? Math.round((learnedLines.length / scopedLines.length) * 100) : 0;

  const bestStreak = scopedLines.reduce(
    (max, { line, color }) => Math.max(max, getLineSrs(line, color, color).streak),
    0
  );

  // Count reviews done today
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const reviewsToday = db.history.filter(
    (h) =>
      h.timestamp >= startOfToday.getTime() &&
      (sideFilter === 'all' || (h.color ?? db.courses[h.courseId]?.color) === sideFilter)
  ).length;

  const sideLabel =
    sideFilter === 'white' ? ' con Blancas' : sideFilter === 'black' ? ' con Negras' : '';

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#161b26] via-[#131720] to-[#0f141c] p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-amber-500/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Repetición Espaciada (SRS)
              </div>

              {/* Side Filter Pills: Todos / Blancas / Negras */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0d1017]/90 p-1">
                <button
                  type="button"
                  onClick={() => setSideFilter('all')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    sideFilter === 'all'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Todos ({whiteDueCount + blackDueCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSideFilter('white')}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    sideFilter === 'white'
                      ? 'bg-slate-100 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>♔</span> Blancas
                  {whiteDueCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 text-[10px] font-bold ${
                        sideFilter === 'white'
                          ? 'bg-amber-500/25 text-amber-900'
                          : 'bg-amber-500/20 text-amber-400'
                      }`}
                    >
                      {whiteDueCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSideFilter('black')}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    sideFilter === 'black'
                      ? 'bg-slate-700 text-white shadow-sm ring-1 ring-slate-500'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>♚</span> Negras
                  {blackDueCount > 0 && (
                    <span className="rounded-full bg-amber-500/20 px-1.5 text-[10px] font-bold text-amber-300">
                      {blackDueCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {dueLines.length > 0 ? (
              <>
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  Tienes{' '}
                  <span className="text-amber-400">
                    {dueLines.length} {dueLines.length === 1 ? 'línea pendiente' : 'líneas pendientes'}
                  </span>{' '}
                  por repasar hoy{sideLabel}
                </h1>
                <p className="text-sm leading-relaxed text-slate-400 sm:text-base">
                  Refuerza tu memoria táctica antes de olvidar las variantes. Completar líneas sin
                  errores amplía automáticamente su intervalo SRS.
                </p>
              </>
            ) : newLines.length > 0 ? (
              <>
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  ¡Al día con tus repasos{sideLabel}! Tienes{' '}
                  <span className="text-emerald-400">
                    {newLines.length} {newLines.length === 1 ? 'línea nueva' : 'líneas nuevas'}
                  </span>{' '}
                  listas para aprender
                </h1>
                <p className="text-sm leading-relaxed text-slate-400 sm:text-base">
                  Estudia nuevos capítulos en Modo Aprender con flechas guiadas y comentarios del
                  PGN para incorporarlos a tu calendario de repetición espaciada.
                </p>
              </>
            ) : (
              <>
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  Todo tu repertorio{sideLabel} está dominado y al día
                </h1>
                <p className="text-sm leading-relaxed text-slate-400 sm:text-base">
                  Importa un nuevo archivo PGN desde Lichess, ChessBase o Chessable para seguir
                  expandiendo tu repertorio de aperturas.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {dueLines.length > 0 && (
              <button
                type="button"
                onClick={() => onStartDueReview(sideFilter)}
                className="group flex items-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:bg-emerald-400 active:scale-[0.98] sm:text-base"
              >
                <Play className="h-5 w-5 fill-slate-950" />
                Repasar{sideFilter === 'black' ? ' Negras' : sideFilter === 'white' ? ' Blancas' : ' ahora'} ({dueLines.length})
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
            )}

            {newLines.length > 0 && (
              <button
                type="button"
                onClick={() => onStartLearnNew(sideFilter)}
                className={`flex items-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold transition-all active:scale-[0.98] sm:text-base ${
                  dueLines.length === 0
                    ? 'bg-emerald-500 font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400'
                    : 'border border-slate-700 bg-slate-800/80 text-slate-100 hover:border-slate-600 hover:bg-slate-800'
                }`}
              >
                <GraduationCap className="h-5 w-5" />
                Aprender nuevas ({newLines.length})
              </button>
            )}

            {dueLines.length === 0 && newLines.length === 0 && (
              <button
                type="button"
                onClick={onOpenImporter}
                className="flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
              >
                <Upload className="h-5 w-5" />
                Importar nuevo PGN
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Metrics Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Pendientes hoy */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#151921] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Pendientes hoy
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{dueLines.length}</span>
            <span className="text-xs text-slate-400">
              {reviewsToday > 0 ? `· ${reviewsToday} repasadas hoy` : 'líneas listas'}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-500"
              style={{
                width: `${
                  dueLines.length + reviewsToday > 0
                    ? Math.round((reviewsToday / (dueLines.length + reviewsToday)) * 100)
                    : 100
                }%`,
              }}
            />
          </div>
        </div>

        {/* Aprendidas vs Nuevas */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#151921] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Aprendidas vs. Nuevas
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <BookOpen className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{learnedLines.length}</span>
            <span className="text-sm font-medium text-slate-400">/ {scopedLines.length}</span>
            <span className="ml-auto rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
              {newLines.length} nuevas
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-sky-400 transition-all duration-500"
              style={{ width: `${learnedPct}%` }}
            />
          </div>
        </div>

        {/* Precisión */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#151921] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {lastSessionAccuracy !== null ? 'Precisión (última sesión)' : 'Precisión global'}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Target className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {displayAccuracy !== null ? `${displayAccuracy}%` : '—'}
            </span>
            <span className="text-xs text-slate-400">
              {totalAttempts > 0
                ? `${totalCorrect}/${totalAttempts} jugadas`
                : lastSessionAccuracy !== null
                  ? 'Sesión reciente'
                  : 'Sin repasos aún'}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-500"
              style={{ width: `${displayAccuracy ?? 0}%` }}
            />
          </div>
        </div>

        {/* Dominadas & Racha */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#151921] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Dominadas (SRS ≥ 14d)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
              <Award className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">{masteredLines.length}</span>
            <span className="ml-auto inline-flex items-center gap-1 rounded-md bg-orange-500/10 px-2 py-0.5 text-xs font-semibold text-orange-300">
              <Flame className="h-3.5 w-3.5" />
              Racha: {bestStreak}
            </span>
          </div>
          <p className="mt-2.5 text-xs text-slate-400">
            Intervalos: 4h → 1d → 3d → 7d → 14d → 30d
          </p>
        </div>
      </section>

      {/* Courses Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Tus Cursos y Repertorios</h2>
            <p className="text-xs text-slate-400">
              Selecciona un repertorio para entrenar capítulos completos o variantes específicas
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllCourses}
            className="flex items-center gap-1.5 text-sm font-medium text-emerald-400 transition-colors hover:text-emerald-300"
          >
            Ver todos
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {allCourses.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-[#141820] px-6 py-12 text-center">
            <Upload className="h-10 w-10 text-slate-500" />
            <h3 className="mt-3 text-base font-semibold text-white">
              Aún no tienes cursos importados
            </h3>
            <p className="mt-1 max-w-md text-sm text-slate-400">
              Sube un archivo .pgn de Lichess, ChessBase o Chessable o pega tus variantes para
              empezar a entrenar.
            </p>
            <button
              type="button"
              onClick={onOpenImporter}
              className="mt-5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              Importar mi primer PGN
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {allCourses.map((course) => {
              const cLines = getCourseLines(course);
              const cDue = cLines.filter((l) => isLineDue(l, now, course.color, course.color)).length;
              const cNew = cLines.filter(
                (l) => getLineSrs(l, course.color, course.color).status === 'new'
              ).length;
              const cLearned = cLines.length - cNew;
              const mastery = getMasteryPercent(cLines, course.color, course.color);

              return (
                <div
                  key={course.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-[#151921] p-5 transition-all hover:border-slate-700/90 hover:bg-[#181d27]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          title={course.color === 'white' ? 'Repertorio con Blancas' : 'Repertorio con Negras'}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-lg font-bold shadow-sm ${
                            course.color === 'white'
                              ? 'border-slate-300/40 bg-slate-100 text-slate-900'
                              : 'border-slate-600 bg-slate-900 text-slate-100'
                          }`}
                        >
                          {course.color === 'white' ? '♔' : '♚'}
                        </span>
                        <div>
                          <button
                            type="button"
                            onClick={() => onOpenCourse(course.id)}
                            className="text-left text-base font-bold text-white transition-colors group-hover:text-emerald-300"
                          >
                            {course.title}
                          </button>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span>{course.color === 'white' ? 'Blancas' : 'Negras'}</span>
                            <span>·</span>
                            <span>{course.chapterIds.length} capítulos</span>
                            <span>·</span>
                            <span>{cLines.length} líneas</span>
                          </div>
                        </div>
                      </div>

                      {cDue > 0 ? (
                        <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-400">
                          {cDue} pendientes
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Al día
                        </span>
                      )}
                    </div>

                    {course.description && (
                      <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-400">
                        {course.description}
                      </p>
                    )}

                    {/* Progress bar */}
                    <div className="mt-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">
                          Dominio SRS ({cLearned}/{cLines.length} aprendidas)
                        </span>
                        <span className="font-semibold text-emerald-400">{mastery}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
                          style={{ width: `${Math.max(mastery, cLearned > 0 ? 6 : 0)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-800/70 pt-4">
                    {cDue > 0 && (
                      <button
                        type="button"
                        onClick={() => onStartCourseReview(course.id)}
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                      >
                        <Play className="h-3.5 w-3.5 fill-white" />
                        Repasar ({cDue})
                      </button>
                    )}
                    {cNew > 0 && (
                      <button
                        type="button"
                        onClick={() => onStartCourseLearn(course.id)}
                        className="flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/20"
                      >
                        <GraduationCap className="h-3.5 w-3.5" />
                        Aprender ({cNew})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenCourse(course.id)}
                      className="ml-auto flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                    >
                      Capítulos
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
