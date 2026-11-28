import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  GitBranch,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { parsePgnText, type ParsedChapterDraft } from '../lib/pgnParser';
import type { PlayerColor } from '../types/chess';

interface PgnImporterModalProps {
  onClose: () => void;
  onImport: (payload: {
    title: string;
    description: string;
    color: PlayerColor;
    chapters: ParsedChapterDraft[];
  }) => void;
}

const QUICK_SAMPLE_PGN = `[Event "Defensa Caro-Kann: Variante del Avance"]
[ChapterName "Cap. 1: Contra 3.e5 (Variante Clásica 3...Af5)"]
[Result "*"]

{ La Caro-Kann ofrece una estructura de peones extremadamente sólida contra 1.e4. }
1. e4 c6 2. d4 d5 3. e5 Bf5! { [%cal Gf5c2] Desarrollamos el alfil de casillas claras ANTES de cerrar la cadena con ...e6. } 4. Nf3 e6 5. Be2 c5! { Golpeamos inmediatamente la base del centro blanco. } (5... Nd7 6. O-O Ne7 7. Nbd2 h6 { Esquema más tranquilo preparando ...c5 en mejores condiciones. }) 6. Be3 cxd4 7. Nxd4 Ne7 { Las negras logran contrajuego activo en el centro. } *

[Event "Defensa Caro-Kann: Variante del Cambio"]
[ChapterName "Cap. 2: Contra 3.exd5 (Variante del Cambio)"]
[Result "*"]

1. e4 c6 2. d4 d5 3. exd5 cxd5 4. Bd3 Nc6 5. c3 Nf6 6. Bf4 Bg4! { Activamos el alfil y presionamos d4. } 7. Qb3 Qd7 8. Nd2 e6 { Posición muy sólida y fácil de jugar con Negras. } *`;

export function PgnImporterModal({ onClose, onImport }: PgnImporterModalProps) {
  const [pgnText, setPgnText] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<PlayerColor>('white');
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cleanFileTitle = fileName
    ? fileName.replace(/\.pgn$/i, '').replace(/[_-]+/g, ' ').trim()
    : undefined;

  const parseResult = useMemo(() => {
    if (!pgnText.trim()) return null;
    return parsePgnText(pgnText, {
      fallbackTitle: title.trim() || cleanFileTitle,
    });
  }, [cleanFileTitle, pgnText, title]);

  const handleFile = async (file: File) => {
    const text = await file.text();
    setPgnText(text);
    setFileName(file.name);
    if (!title.trim()) {
      const cleanName = file.name.replace(/\.pgn$/i, '').replace(/[_-]+/g, ' ').trim();
      setTitle(cleanName);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleLoadQuickSample = () => {
    setPgnText(QUICK_SAMPLE_PGN);
    setTitle('Defensa Caro-Kann — Esencial');
    setDescription('Repertorio sólido con Negras frente al Avance y la Variante del Cambio.');
    setColor('black');
    setFileName(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parseResult || parseResult.chapters.length === 0) return;

    const fallbackTitle =
      parseResult.chapters[0]?.headers?.Event &&
      parseResult.chapters[0].headers.Event !== '?'
        ? parseResult.chapters[0].headers.Event.split(':')[0].trim()
        : parseResult.chapters[0]?.title || 'Nuevo Repertorio';

    onImport({
      title: title.trim() || fallbackTitle,
      description: description.trim(),
      color,
      chapters: parseResult.chapters,
    });
  };

  const canSubmit = Boolean(parseResult && parseResult.chapters.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#141821] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Importar Curso / Repertorio PGN</h2>
              <p className="text-xs text-slate-400">
                Compatible con Lichess Studies, ChessBase, Chessable y múltiples partidas/variantes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto p-6">
          <div className="space-y-5">
            {/* Top fields: Title + Color */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Nombre del curso / repertorio
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Defensa Francesa — Repertorio Completo"
                  className="w-full rounded-xl border border-slate-700/90 bg-[#0e1117] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Bando a entrenar
                </label>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-700/90 bg-[#0e1117] p-1">
                  <button
                    type="button"
                    onClick={() => setColor('white')}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                      color === 'white'
                        ? 'bg-slate-100 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>♔</span> Blancas
                  </button>
                  <button
                    type="button"
                    onClick={() => setColor('black')}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                      color === 'black'
                        ? 'bg-slate-700 text-white shadow-sm ring-1 ring-slate-500'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>♚</span> Negras
                  </button>
                </div>
              </div>
            </div>

            {/* Optional Description */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Descripción (opcional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notas breves sobre este repertorio..."
                className="w-full rounded-xl border border-slate-700/90 bg-[#0e1117] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
                isDragging
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-slate-700/80 bg-[#0f131b] hover:border-slate-600'
              }`}
            >
              <FileText className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-200">
                {fileName ? (
                  <span className="text-emerald-400">Archivo cargado: {fileName}</span>
                ) : (
                  'Arrastra un archivo .pgn aquí o selecciónalo desde tu equipo'
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Seleccionar archivo .pgn
                </button>
                <button
                  type="button"
                  onClick={handleLoadQuickSample}
                  className="flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Cargar ejemplo Caro-Kann
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pgn,text/plain"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Raw PGN Textarea */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  O pega el texto PGN directamente
                </label>
                {pgnText && (
                  <button
                    type="button"
                    onClick={() => {
                      setPgnText('');
                      setFileName(null);
                    }}
                    className="text-xs text-slate-400 hover:text-rose-400"
                  >
                    Limpiar
                  </button>
                )}
              </div>
              <textarea
                rows={6}
                value={pgnText}
                onChange={(e) => setPgnText(e.target.value)}
                placeholder={`[Event "Mi Repertorio: Capítulo 1"]\n[ChapterName "Línea principal"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5! { Apertura Española } (3... Nf6 4. O-O) *`}
                className="font-mono-chess w-full rounded-xl border border-slate-700/90 bg-[#0e1117] p-3.5 text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Live Parse Preview */}
            {parseResult && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0e1219] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {parseResult.chapters.length > 0 ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                    )}
                    <span className="text-sm font-bold text-white">
                      Vista previa del análisis PGN
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                      {parseResult.chapters.length}{' '}
                      {parseResult.chapters.length === 1 ? 'capítulo' : 'capítulos'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-300">
                      <GitBranch className="h-3 w-3" />
                      {parseResult.totalLines}{' '}
                      {parseResult.totalLines === 1 ? 'línea SRS' : 'líneas SRS'}
                    </span>
                    {parseResult.totalSubVariations > 0 && (
                      <span
                        title="Variantes con menos de 3 jugadas por bando diferentes a la línea principal: se guardan aparte para el Visor PGN (sin SRS)"
                        className="rounded-md bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300"
                      >
                        {parseResult.totalSubVariations}{' '}
                        {parseResult.totalSubVariations === 1
                          ? 'subvariante (visor)'
                          : 'subvariantes (visor)'}
                      </span>
                    )}
                  </div>
                </div>

                {parseResult.chapters.length > 0 ? (
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {parseResult.chapters.map((ch, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-lg bg-[#151a24] px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-slate-200">
                          {i + 1}. {ch.title}
                        </span>
                        <span className="ml-3 shrink-0 text-slate-400">
                          {ch.lines.length} {ch.lines.length === 1 ? 'línea SRS' : 'líneas SRS'}
                          {ch.subVariations.length > 0 && (
                            <span className="text-purple-300">
                              {' '}
                              · {ch.subVariations.length} subvar.
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-amber-300">
                    No se detectaron jugadas válidas en el texto PGN. Verifica el formato e intenta
                    nuevamente.
                  </p>
                )}

                {parseResult.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    <div className="font-semibold">Avisos del parser ({parseResult.warnings.length}):</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-amber-200/80">
                      {parseResult.warnings.slice(0, 4).map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                      {parseResult.warnings.length > 4 && (
                        <li>...y {parseResult.warnings.length - 4} avisos más.</li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Buttons */}
          <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Importar {parseResult?.totalLines ? `(${parseResult.totalLines} líneas)` : ''}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
