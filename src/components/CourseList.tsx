import {
  ArrowRight,
  Download,
  GraduationCap,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { getMasteryPercent, isLineDue, isLineLearned } from '../lib/srs';
import type { AppDatabase, Course, PlayerColor, TrainableLine } from '../types/chess';

interface CourseListProps {
  db: AppDatabase;
  onOpenCourse: (courseId: string) => void;
  onStartCourseReview: (courseId: string, forceAll?: boolean) => void;
  onStartCourseLearn: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onOpenImporter: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetSamples: () => void;
}

export function CourseList({
  db,
  onOpenCourse,
  onStartCourseReview,
  onStartCourseLearn,
  onDeleteCourse,
  onOpenImporter,
  onExportBackup,
  onImportBackup,
  onResetSamples,
}: CourseListProps) {
  const [colorFilter, setColorFilter] = useState<'all' | PlayerColor>('all');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const now = Date.now();
  const courses = Object.values(db.courses)
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((c) => (colorFilter === 'all' ? true : c.color === colorFilter))
    .filter((c) => {
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
    });

  const getCourseLines = (course: Course): TrainableLine[] => {
    const res: TrainableLine[] = [];
    for (const chId of course.chapterIds) {
      const ch = db.chapters[chId];
      if (!ch) continue;
      for (const lineId of ch.lineIds) {
        const line = db.lines[lineId];
        if (line) res.push(line);
      }
    }
    return res;
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Cursos y Repertorios
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Organiza tus archivos PGN por repertorio, color y capítulos con progreso SRS persistente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            title="Exportar copia de seguridad JSON"
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-[#151921] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar backup
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            title="Restaurar copia de seguridad JSON"
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-[#151921] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            Restaurar
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportBackup(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={onOpenImporter}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-emerald-950/40 transition-colors hover:bg-emerald-500"
          >
            <Upload className="h-4 w-4" />
            Nuevo PGN
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar repertorio o apertura..."
            className="w-full rounded-xl border border-slate-800 bg-[#151921] py-2 pr-4 pl-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#151921] p-1">
          {(['all', 'white', 'black'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setColorFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                colorFilter === key
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {key === 'all' ? 'Todos' : key === 'white' ? '♔ Blancas' : '♚ Negras'}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {courses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-[#141820] px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-200">No se encontraron cursos</p>
          <p className="mt-1 text-sm text-slate-400">
            Importa un archivo PGN o restaura los cursos de ejemplo para empezar.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onOpenImporter}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              Importar PGN
            </button>
            <button
              type="button"
              onClick={onResetSamples}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              Cargar ejemplos
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {courses.map((course) => {
            const lines = getCourseLines(course);
            const dueCount = lines.filter((l) => isLineDue(l, now)).length;
            const learnedCount = lines.filter((l) => isLineLearned(l)).length;
            const newCount = lines.length - learnedCount;
            const masteredCount = lines.filter((l) => l.srs.status === 'mastered').length;
            const masteryPct = getMasteryPercent(lines);
            const isDeleting = confirmDeleteId === course.id;

            return (
              <div
                key={course.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-[#151921] p-5 transition-all hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-xl shadow-sm ${
                          course.color === 'white'
                            ? 'border-slate-300/40 bg-slate-100 text-slate-900'
                            : 'border-slate-600 bg-slate-950 text-slate-100'
                        }`}
                      >
                        {course.color === 'white' ? '♔' : '♚'}
                      </span>
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenCourse(course.id)}
                          className="text-left text-lg font-bold text-white transition-colors hover:text-emerald-300"
                        >
                          {course.title}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="rounded bg-slate-800/90 px-2 py-0.5 font-medium text-slate-300">
                            {course.color === 'white' ? 'Blancas' : 'Negras'}
                          </span>
                          <span>{course.chapterIds.length} capítulos</span>
                          <span>·</span>
                          <span>{lines.length} líneas</span>
                        </div>
                      </div>
                    </div>

                    {isDeleting ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCourse(course.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          Eliminar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-slate-800 px-2 py-1 text-xs text-slate-300 hover:bg-slate-700"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(course.id)}
                        title="Eliminar curso"
                        className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {course.description && (
                    <p className="mt-3 text-xs leading-relaxed text-slate-400">
                      {course.description}
                    </p>
                  )}

                  {/* Mini stats row */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800/70 bg-[#10131a] p-3 text-center">
                    <div>
                      <div className="text-base font-bold text-amber-400">{dueCount}</div>
                      <div className="text-[11px] text-slate-400">Pendientes</div>
                    </div>
                    <div className="border-x border-slate-800/80">
                      <div className="text-base font-bold text-sky-400">{newCount}</div>
                      <div className="text-[11px] text-slate-400">Nuevas</div>
                    </div>
                    <div>
                      <div className="text-base font-bold text-emerald-400">{masteredCount}</div>
                      <div className="text-[11px] text-slate-400">Dominadas</div>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Progreso de dominio</span>
                      <span className="font-semibold text-emerald-400">{masteryPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
                        style={{ width: `${Math.max(masteryPct, learnedCount > 0 ? 5 : 0)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-4">
                  {dueCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => onStartCourseReview(course.id, false)}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5 fill-white" />
                      Repasar ({dueCount})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartCourseReview(course.id, true)}
                      className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Práctica libre
                    </button>
                  )}

                  {newCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onStartCourseLearn(course.id)}
                      className="flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
                    >
                      <GraduationCap className="h-3.5 w-3.5" />
                      Aprender ({newCount})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenCourse(course.id)}
                    className="ml-auto flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    Ver capítulos
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
