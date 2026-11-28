import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  GitBranch,
  GraduationCap,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  formatDueStatusEs,
  getLineAccuracy,
  getLineSrs,
  getMasteryPercent,
  isLineDue,
  isLineLearned,
} from '../lib/srs';
import type {
  AppDatabase,
  Chapter,
  Course,
  ParsedMove,
  PlayerColor,
  SubVariation,
  TrainableLine,
} from '../types/chess';

export interface PgnViewerLaunchConfig {
  chapter: Chapter;
  lines: TrainableLine[];
  boardColor: PlayerColor;
  subtitle: string;
  isSubVariationMode: boolean;
  focusMoves?: ParsedMove[];
  focusPly?: number;
}

interface CourseDetailProps {
  db: AppDatabase;
  course: Course;
  onBack: () => void;
  onChangeCourseColor: (courseId: string, color: PlayerColor) => void;
  onDeleteLine: (lineId: string) => void;
  onDeleteSubVariation: (chapterId: string, subVariationId: string) => void;
  onOpenPgnViewer: (config: PgnViewerLaunchConfig) => void;
  onStartSession: (
    mode: 'learn' | 'review',
    lineIds: string[],
    title: string,
    trainAsColor: PlayerColor
  ) => void;
}

type LineFilter = 'all' | 'due' | 'new' | 'mastered';
type ChapterScope = 'all-variants' | 'main-only';

export function CourseDetail({
  db,
  course,
  onBack,
  onChangeCourseColor,
  onDeleteLine,
  onDeleteSubVariation,
  onOpenPgnViewer,
  onStartSession,
}: CourseDetailProps) {
  const [filter, setFilter] = useState<LineFilter>('all');
  const [chapterScope, setChapterScope] = useState<ChapterScope>('all-variants');
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});
  const [confirmDeleteLineId, setConfirmDeleteLineId] = useState<string | null>(null);

  const now = Date.now();
  const activeColor = course.color;
  const chapters: Chapter[] = course.chapterIds
    .map((id) => db.chapters[id])
    .filter((c): c is Chapter => Boolean(c));

  const allLines: TrainableLine[] = chapters.flatMap((ch) =>
    ch.lineIds.map((id) => db.lines[id]).filter((l): l is TrainableLine => Boolean(l))
  );

  const dueLines = allLines.filter((l) => isLineDue(l, now, activeColor, activeColor));
  const newLines = allLines.filter(
    (l) => getLineSrs(l, activeColor, activeColor).status === 'new'
  );
  const masteredLines = allLines.filter(
    (l) => getLineSrs(l, activeColor, activeColor).status === 'mastered'
  );
  const masteryPct = getMasteryPercent(allLines, activeColor, activeColor);

  const toggleChapter = (chapterId: string) => {
    setExpandedChapters((prev) => ({ ...prev, [chapterId]: !prev[chapterId] }));
  };

  const matchesFilter = (line: TrainableLine) => {
    const srs = getLineSrs(line, activeColor, activeColor);
    switch (filter) {
      case 'due':
        return isLineDue(line, now, activeColor, activeColor);
      case 'new':
        return srs.status === 'new';
      case 'mastered':
        return srs.status === 'mastered';
      default:
        return true;
    }
  };

  const getStatusBadge = (line: TrainableLine) => {
    const srs = getLineSrs(line, activeColor, activeColor);
    if (srs.status === 'new') {
      return (
        <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
          Nueva
        </span>
      );
    }
    if (isLineDue(line, now, activeColor, activeColor)) {
      return (
        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-400">
          Pendiente
        </span>
      );
    }
    if (srs.status === 'mastered') {
      return (
        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
          Dominada
        </span>
      );
    }
    return (
      <span className="rounded-md bg-slate-700/70 px-2 py-0.5 text-[11px] font-medium text-slate-300">
        En repaso
      </span>
    );
  };

  const formatMovesPreview = (moves: ParsedMove[]) => {
    const previewMoves = moves.slice(0, 8);
    const parts: string[] = [];
    previewMoves.forEach((m, idx) => {
      if (m.color === 'w') {
        parts.push(`${m.moveNumber}.${m.san}`);
      } else if (idx === 0) {
        parts.push(`${m.moveNumber}...${m.san}`);
      } else {
        parts.push(m.san);
      }
    });
    return parts.join(' ') + (moves.length > 8 ? ' ...' : '');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 transition-colors hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver a Cursos
      </button>

      {/* Course Header Card */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#151921] p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border text-2xl shadow-md ${
                course.color === 'white'
                  ? 'border-slate-300/40 bg-slate-100 text-slate-900'
                  : 'border-slate-600 bg-slate-950 text-slate-100'
              }`}
            >
              {course.color === 'white' ? '♔' : '♚'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-extrabold text-white sm:text-2xl">{course.title}</h1>
                {/* Interactive Training Side Switcher */}
                <div
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0e1219] p-1"
                  title="Cambia el bando que entrenas en este curso (cada bando guarda su propio progreso SRS)"
                >
                  <button
                    type="button"
                    onClick={() => onChangeCourseColor(course.id, 'white')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                      activeColor === 'white'
                        ? 'bg-slate-100 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ♔ Blancas
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeCourseColor(course.id, 'black')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                      activeColor === 'black'
                        ? 'bg-slate-700 text-white shadow-sm ring-1 ring-slate-500'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ♚ Negras
                  </button>
                </div>
              </div>
              {course.description && (
                <p className="mt-1.5 max-w-2xl text-sm text-slate-400">{course.description}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-400">
                <span>{chapters.length} capítulos</span>
                <span>·</span>
                <span>{allLines.length} líneas totales</span>
                <span>·</span>
                <span className="font-semibold text-emerald-400">{masteryPct}% dominio SRS</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {dueLines.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStartSession(
                    'review',
                    dueLines.map((l) => l.id),
                    `Repaso (${activeColor === 'white' ? 'Blancas' : 'Negras'}): ${course.title}`,
                    activeColor
                  )
                }
                className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Repasar pendientes ({dueLines.length})
              </button>
            )}
            {newLines.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStartSession(
                    'learn',
                    newLines.map((l) => l.id),
                    `Aprender (${activeColor === 'white' ? 'Blancas' : 'Negras'}): ${course.title}`,
                    activeColor
                  )
                }
                className="flex items-center gap-2 rounded-xl border border-sky-500/35 bg-sky-500/15 px-4 py-2.5 text-sm font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                <GraduationCap className="h-4 w-4" />
                Aprender nuevas ({newLines.length})
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onStartSession(
                  'review',
                  allLines.map((l) => l.id),
                  `Práctica (${activeColor === 'white' ? 'Blancas' : 'Negras'}): ${course.title}`,
                  activeColor
                )
              }
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              <Sparkles className="h-4 w-4 text-emerald-400" />
              Repasar todo
            </button>
          </div>
        </div>

        {/* Course Progress Bar */}
        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
            style={{ width: `${masteryPct}%` }}
          />
        </div>
      </div>

      {/* Filter Pills & Expand/Collapse All */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: `Todas (${allLines.length})` },
              { key: 'due', label: `Pendientes (${dueLines.length})` },
              { key: 'new', label: `Nuevas (${newLines.length})` },
              { key: 'mastered', label: `Dominadas (${masteredLines.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.key
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'bg-[#151921] text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Scope Selector: All Variants vs Main Line Only */}
          <div
            className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-[#151921] p-1"
            title="Elige si al iniciar un capítulo entrenas todas sus variantes o solo la línea principal"
          >
            <button
              type="button"
              onClick={() => setChapterScope('all-variants')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                chapterScope === 'all-variants'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Todas las variantes
            </button>
            <button
              type="button"
              onClick={() => setChapterScope('main-only')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                chapterScope === 'main-only'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo línea principal
            </button>
          </div>

          {chapters.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const anyOpen = chapters.some((ch) => Boolean(expandedChapters[ch.id]));
                if (anyOpen) {
                  setExpandedChapters({});
                } else {
                  const allOpen: Record<string, boolean> = {};
                  chapters.forEach((ch) => {
                    allOpen[ch.id] = true;
                  });
                  setExpandedChapters(allOpen);
                }
              }}
              className="rounded-xl border border-slate-800 bg-[#151921] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              {chapters.some((ch) => Boolean(expandedChapters[ch.id]))
                ? 'Recoger capítulos'
                : 'Desglosar todos'}
            </button>
          )}
        </div>
      </div>

      {/* Chapters List */}
      <div className="space-y-4">
        {chapters.map((chapter) => {
          const chLines = chapter.lineIds
            .map((id) => db.lines[id])
            .filter((l): l is TrainableLine => Boolean(l));
          const visibleLines = chLines.filter(matchesFilter);

          if (filter !== 'all' && visibleLines.length === 0) {
            return null;
          }

          const chDue = chLines.filter((l) => isLineDue(l, now, activeColor, activeColor)).length;
          const chLearned = chLines.filter((l) => isLineLearned(l, activeColor, activeColor)).length;
          const chMastery = getMasteryPercent(chLines, activeColor, activeColor);
          const isOpen = Boolean(expandedChapters[chapter.id]);

          const subVars: SubVariation[] = chapter.subVariations ?? [];

          // Main line always first, followed by sub-variations of this chapter
          const orderedChLines = [...chLines].sort((a, b) =>
            a.isMainLine === b.isMainLine ? 0 : a.isMainLine ? -1 : 1
          );
          const sessionLinesForChapter =
            chapterScope === 'main-only'
              ? orderedChLines.filter((l) => l.isMainLine).slice(0, 1)
              : orderedChLines;

          return (
            <div
              key={chapter.id}
              className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#151921]"
            >
              {/* Chapter Header */}
              <div className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:px-5">
                <button
                  type="button"
                  onClick={() => toggleChapter(chapter.id)}
                  className="flex flex-1 items-center gap-3 text-left"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-white">
                        {chapter.title}{' '}
                        <span className="font-medium text-slate-400">
                          ({chLines.length} {chLines.length === 1 ? 'línea' : 'líneas'})
                        </span>
                      </h2>
                      {subVars.length > 0 && (
                        <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
                          +{subVars.length} {subVars.length === 1 ? 'subvar.' : 'subvars.'}
                        </span>
                      )}
                      {chDue > 0 && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-400">
                          {chDue} pend.
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-slate-400">
                      <span>
                        {chLearned}/{chLines.length} aprendidas
                      </span>
                      <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-800 sm:block">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${chMastery}%` }}
                        />
                      </div>
                      <span className="hidden font-medium text-emerald-400 sm:inline">
                        {chMastery}%
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex flex-wrap shrink-0 items-center gap-2 pl-10 sm:pl-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPgnViewer({
                        chapter,
                        lines: orderedChLines,
                        boardColor: activeColor,
                        subtitle: 'Árbol completo del capítulo (estilo ChessBase)',
                        isSubVariationMode: false,
                      })
                    }
                    title="Abrir el árbol completo del capítulo en el Visor PGN"
                    className="flex items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1.5 text-xs font-semibold text-purple-300 transition-colors hover:bg-purple-500/20"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Visor PGN</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleChapter(chapter.id)}
                    className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white"
                  >
                    <GitBranch className="h-3.5 w-3.5 text-purple-400" />
                    <span>
                      {isOpen
                        ? 'Ocultar'
                        : `Desglosar (${visibleLines.length + subVars.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartSession(
                        'learn',
                        sessionLinesForChapter.map((l) => l.id),
                        `Aprender: ${chapter.title}`,
                        activeColor
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    Aprender
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartSession(
                        'review',
                        sessionLinesForChapter.map((l) => l.id),
                        `Repasar: ${chapter.title}`,
                        activeColor
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <Play className="h-3.5 w-3.5 fill-white" />
                    Repasar
                  </button>
                </div>
              </div>

              {/* Lines inside Chapter */}
              {isOpen && (
                <div className="divide-y divide-slate-800/70 border-t border-slate-800/80 bg-[#11151d]">
                  {visibleLines.map((line) => {
                    const srs = getLineSrs(line, activeColor, activeColor);
                    const acc = getLineAccuracy(line, activeColor, activeColor);
                    return (
                      <div
                        key={line.id}
                        className="flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[#161b26] sm:flex-row sm:items-center sm:px-5"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                              {!line.isMainLine && (
                                <GitBranch className="h-3.5 w-3.5 text-purple-400" />
                              )}
                              {line.branchLabel}
                            </span>
                            {getStatusBadge(line)}
                            {srs.status !== 'new' && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Clock className="h-3 w-3" />
                                {formatDueStatusEs(line, now, activeColor, activeColor)}
                              </span>
                            )}
                            {acc !== null && (
                              <span className="text-[11px] font-medium text-emerald-400">
                                · {acc}% precisión
                              </span>
                            )}
                          </div>
                          <p className="font-mono-chess truncate text-xs text-slate-400">
                            {formatMovesPreview(line.moves)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[11px] text-slate-500">
                            {line.moves.length} medias jug.
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenPgnViewer({
                                chapter,
                                lines: orderedChLines,
                                boardColor: activeColor,
                                subtitle: `${line.branchLabel} · Visor PGN`,
                                isSubVariationMode: false,
                                focusMoves: line.moves,
                                focusPly: line.moves.length - 1,
                              })
                            }
                            title="Ver esta línea en el Visor PGN (estilo ChessBase)"
                            className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-1.5 text-purple-300 transition-colors hover:bg-purple-500/20"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onStartSession(
                                'learn',
                                [line.id],
                                `${chapter.title} · ${line.branchLabel}`,
                                activeColor
                              )
                            }
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/40 hover:text-sky-300"
                          >
                            Aprender
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onStartSession(
                                'review',
                                [line.id],
                                `${chapter.title} · ${line.branchLabel}`,
                                activeColor
                              )
                            }
                            className="rounded-lg bg-emerald-600/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            Repasar
                          </button>

                          {confirmDeleteLineId === line.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteLine(line.id);
                                  setConfirmDeleteLineId(null);
                                }}
                                className="rounded-lg bg-rose-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                              >
                                Borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLineId(null)}
                                className="rounded-lg bg-slate-800 px-2 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLineId(line.id)}
                              title="Eliminar esta línea"
                              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Dedicated Non-SRS Sub-variations Section (ChessBase PGN Viewer) */}
                  {subVars.length > 0 && (
                    <div className="border-t border-purple-500/20 bg-[#0e1119] px-4 py-3 sm:px-5">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-3.5 w-3.5 text-purple-400" />
                          <span className="text-xs font-bold uppercase tracking-wider text-purple-300">
                            Subvariantes ({subVars.length})
                          </span>
                          <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                            Menos de 3 jugadas/bando distintas · Solo visor PGN (sin SRS)
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {subVars.map((sub) => (
                          <div
                            key={sub.id}
                            className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800/90 bg-[#141824] px-3.5 py-2.5 transition-colors hover:border-purple-500/30 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2">
                                <GitBranch className="h-3.5 w-3.5 shrink-0 text-purple-400" />
                                <span className="truncate text-xs font-semibold text-slate-200">
                                  {sub.branchLabel}
                                </span>
                                <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-300">
                                  Sin SRS
                                </span>
                              </div>
                              <p className="font-mono-chess truncate text-[11px] text-slate-400">
                                {formatMovesPreview(sub.moves)}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenPgnViewer({
                                    chapter,
                                    lines: orderedChLines,
                                    boardColor: activeColor,
                                    subtitle: `${sub.branchLabel} · Solo visor PGN`,
                                    isSubVariationMode: true,
                                    focusMoves: sub.moves,
                                    focusPly: sub.deviationPly,
                                  })
                                }
                                className="flex items-center gap-1.5 rounded-lg border border-purple-500/35 bg-purple-500/15 px-2.5 py-1.5 text-xs font-semibold text-purple-200 transition-colors hover:bg-purple-500/25"
                              >
                                <BookOpen className="h-3.5 w-3.5" />
                                Abrir visor PGN
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSubVariation(chapter.id, sub.id)}
                                title="Eliminar subvariante"
                                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
