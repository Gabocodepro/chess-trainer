import {
  ArrowLeft,
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  MessageSquareText,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { BOARD_THEMES } from '../lib/boardThemes';
import { NAG_DESCRIPTIONS } from '../lib/pgnParser';
import { soundEngine } from '../lib/sound';
import type {
  AppSettings,
  BoardArrow,
  ParsedMove,
  PgnTreeNode,
  PlayerColor,
  SubVariation,
  TrainableLine,
} from '../types/chess';
import { BoardResizeGrip, BoardSizeControls, DEFAULT_BOARD_SIZE } from './BoardResizer';

interface PgnViewerModalProps {
  title: string;
  subtitle?: string;
  isSubVariationMode?: boolean;
  boardColor: PlayerColor;
  settings: AppSettings;
  moveTree?: PgnTreeNode;
  fallbackStartFen: string;
  fallbackIntroComment: string;
  fallbackLines: TrainableLine[];
  fallbackSubVariations?: SubVariation[];
  /** Optional move sequence to focus immediately upon opening (e.g. a specific variant or sub-variation) */
  initialFocusMoves?: ParsedMove[];
  initialFocusPly?: number;
  onChangeBoardSize: (sizePx: number) => void;
  onClose: () => void;
}

/**
 * Synthesizes a PgnTreeNode from lines + subVariations for chapters imported before `moveTree` was stored.
 */
function buildFallbackTree(
  startFen: string,
  introComment: string,
  lines: TrainableLine[],
  subVariations: SubVariation[] = []
): PgnTreeNode {
  let idCounter = 0;
  const root: PgnTreeNode = {
    id: `fb_${idCounter++}`,
    move: null,
    fen: startFen,
    introComment,
    children: [],
  };

  const insertSequence = (moves: ParsedMove[]) => {
    let curr = root;
    for (const move of moves) {
      let existing = curr.children.find((c) => c.move?.uci === move.uci);
      if (!existing) {
        existing = {
          id: `fb_${idCounter++}`,
          move,
          fen: move.fenAfter,
          children: [],
        };
        curr.children.push(existing);
      }
      curr = existing;
    }
  };

  // Main line first, then other variants, then sub-variations
  const orderedLines = [...lines].sort((a, b) =>
    a.isMainLine === b.isMainLine ? 0 : a.isMainLine ? -1 : 1
  );
  for (const l of orderedLines) insertSequence(l.moves);
  for (const s of subVariations) insertSequence(s.moves);

  return root;
}

export function PgnViewerModal({
  title,
  subtitle,
  isSubVariationMode = false,
  boardColor,
  settings,
  moveTree,
  fallbackStartFen,
  fallbackIntroComment,
  fallbackLines,
  fallbackSubVariations = [],
  initialFocusMoves,
  initialFocusPly,
  onChangeBoardSize,
  onClose,
}: PgnViewerModalProps) {
  const tree = useMemo(
    () =>
      moveTree ??
      buildFallbackTree(
        fallbackStartFen,
        fallbackIntroComment,
        fallbackLines,
        fallbackSubVariations
      ),
    [fallbackIntroComment, fallbackLines, fallbackStartFen, fallbackSubVariations, moveTree]
  );

  // Build quick lookup maps: nodeId -> node & nodeId -> parentId
  const { nodeMap, parentMap } = useMemo(() => {
    const nMap = new Map<string, PgnTreeNode>();
    const pMap = new Map<string, string | null>();

    const walk = (node: PgnTreeNode, parentId: string | null) => {
      nMap.set(node.id, node);
      pMap.set(node.id, parentId);
      for (const child of node.children) {
        walk(child, node.id);
      }
    };
    walk(tree, null);
    return { nodeMap: nMap, parentMap: pMap };
  }, [tree]);

  // Resolve initial active node (jump straight to a focused sub-variation/variant if requested)
  const initialNodeId = useMemo(() => {
    if (!initialFocusMoves || initialFocusMoves.length === 0) {
      return tree.id;
    }
    const targetLen =
      initialFocusPly !== undefined
        ? Math.min(initialFocusMoves.length, Math.max(1, initialFocusPly + 1))
        : initialFocusMoves.length;
    let curr = tree;
    for (let i = 0; i < targetLen; i++) {
      const targetUci = initialFocusMoves[i].uci;
      const next = curr.children.find((c) => c.move?.uci === targetUci);
      if (!next) break;
      curr = next;
    }
    return curr.id;
  }, [initialFocusMoves, initialFocusPly, tree]);

  const [activeNodeId, setActiveNodeId] = useState<string>(initialNodeId);
  const [orientation, setOrientation] = useState<PlayerColor>(boardColor);

  const activeNode = nodeMap.get(activeNodeId) ?? tree;
  const activeMove = activeNode.move;

  const selectNode = useCallback(
    (nodeId: string, playSound = true) => {
      const target = nodeMap.get(nodeId);
      if (!target) return;
      setActiveNodeId(nodeId);
      if (playSound && target.move) {
        if (target.move.isCheck || target.move.isCheckmate) {
          soundEngine.play('check');
        } else if (target.move.isCapture) {
          soundEngine.play('capture');
        } else {
          soundEngine.play('move');
        }
      }
    },
    [nodeMap]
  );

  const goStart = useCallback(() => selectNode(tree.id, false), [selectNode, tree.id]);

  const goBack = useCallback(() => {
    const parentId = parentMap.get(activeNode.id);
    if (parentId) selectNode(parentId, false);
  }, [activeNode.id, parentMap, selectNode]);

  const goForward = useCallback(() => {
    const firstChild = activeNode.children[0];
    if (firstChild) selectNode(firstChild.id, true);
  }, [activeNode.children, selectNode]);

  const goEnd = useCallback(() => {
    let curr = activeNode;
    while (curr.children.length > 0) {
      curr = curr.children[0];
    }
    selectNode(curr.id, false);
  }, [activeNode, selectNode]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        goEnd();
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goBack, goEnd, goForward, goStart, onClose]);

  const boardArrows: BoardArrow[] = useMemo(() => {
    return activeMove?.arrows ?? [];
  }, [activeMove]);

  const squareStyles: Record<string, React.CSSProperties> = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (activeMove) {
      styles[activeMove.from] = { backgroundColor: 'rgba(250, 204, 21, 0.26)' };
      styles[activeMove.to] = { backgroundColor: 'rgba(250, 204, 21, 0.38)' };
      for (const hl of activeMove.highlights) {
        styles[hl.square] = { ...(styles[hl.square] ?? {}), backgroundColor: hl.color };
      }
    }
    return styles;
  }, [activeMove]);

  const theme = BOARD_THEMES[settings.boardTheme];

  /**
   * ChessBase-style recursive renderer for a move sequence + its side variations.
   */
  const renderLineSequence = (
    startNode: PgnTreeNode,
    depth: number,
    forceMoveNumber: boolean
  ): React.ReactNode => {
    const elements: React.ReactNode[] = [];
    let curr: PgnTreeNode | undefined = startNode;
    let needMoveNum = forceMoveNumber;

    while (curr && curr.move) {
      const node: PgnTreeNode = curr;
      const move = node.move;
      if (!move) break;
      const isSelected = node.id === activeNode.id;
      const showNumber = move.color === 'w' || needMoveNum;
      const prefix = move.color === 'w' ? `${move.moveNumber}.` : `${move.moveNumber}...`;

      // Find sibling variations attached to the parent of `node` (when `node` is the first child)
      const parentId = parentMap.get(node.id);
      const parent = parentId ? nodeMap.get(parentId) : null;
      const siblingVariations =
        parent && parent.children[0]?.id === node.id ? parent.children.slice(1) : [];

      elements.push(
        <Fragment key={node.id}>
          <button
            type="button"
            onClick={() => selectNode(node.id, true)}
            className={`mr-1 mb-0.5 inline-flex items-baseline rounded px-1.5 py-0.5 font-mono-chess text-xs transition-colors ${
              isSelected
                ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                : depth === 0
                  ? 'font-semibold text-slate-100 hover:bg-slate-800'
                  : 'text-slate-300 hover:bg-slate-800/80'
            }`}
          >
            {showNumber && (
              <span className={`mr-0.5 ${isSelected ? 'text-slate-900' : 'text-slate-500'}`}>
                {prefix}
              </span>
            )}
            <span>{move.san}</span>
            {move.nags.length > 0 && (
              <span className={`ml-0.5 font-bold ${isSelected ? 'text-slate-950' : 'text-amber-400'}`}>
                {move.nags.join('')}
              </span>
            )}
          </button>

          {move.comment && (
            <span className="mr-1.5 text-[11px] italic text-emerald-300/80">
              {`{${move.comment.length > 90 ? `${move.comment.slice(0, 90)}…` : move.comment}}`}
            </span>
          )}

          {siblingVariations.length > 0 && (
            <div className="my-1.5 ml-3 space-y-1 border-l-2 border-purple-500/40 pl-2.5">
              {siblingVariations.map((variationRoot) => (
                <div
                  key={variationRoot.id}
                  className="rounded-lg bg-purple-500/[0.06] px-2 py-1 text-xs leading-relaxed"
                >
                  <span className="mr-1 font-mono-chess text-purple-400">(</span>
                  {renderLineSequence(variationRoot, depth + 1, true)}
                  <span className="font-mono-chess text-purple-400">)</span>
                </div>
              ))}
            </div>
          )}
        </Fragment>
      );

      needMoveNum = siblingVariations.length > 0 || Boolean(move.comment);
      curr = node.children[0];
    }

    return elements;
  };

  const activeComment = activeMove ? activeMove.comment : tree.introComment ?? '';
  const boardSizePx = settings.boardSizePx || DEFAULT_BOARD_SIZE;

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-6 lg:py-6">
      {/* Independent Full-Page Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-800 bg-[#151921] px-3 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-purple-300 ring-1 ring-purple-500/30">
                <BookOpen className="h-3.5 w-3.5" /> Visor PGN
              </span>
              {isSubVariationMode && (
                <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                  Solo consulta · sin SRS
                </span>
              )}
              <h1 className="truncate text-sm font-bold text-white sm:text-base">{title}</h1>
            </div>
            {subtitle && <p className="mt-0.5 truncate text-xs text-slate-400">{subtitle}</p>}
          </div>
        </div>

        {/* Board Size Controls */}
        <div className="flex items-center gap-2">
          <BoardSizeControls sizePx={boardSizePx} onChangeSize={onChangeBoardSize} />
        </div>
      </div>

      {/* Main Responsive Split Grid (same generous layout as Learn & Review) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_460px]">
        {/* Left: Resizable Static Chessboard + Navigation Controls */}
        <div className="flex flex-col items-center gap-3 lg:sticky lg:top-20">
          <div
            style={{ maxWidth: `${boardSizePx}px` }}
            className="relative aspect-square w-full select-none"
          >
            <div className="h-full w-full overflow-hidden rounded-xl border border-slate-700/80 shadow-2xl shadow-black/60">
              <Chessboard
                options={{
                  id: 'chess-recall-pgn-viewer-board',
                  position: activeNode.fen,
                  boardOrientation: orientation,
                  arrows: boardArrows,
                  squareStyles,
                  showNotation: settings.showCoordinates,
                  animationDurationInMs: 180,
                  allowDragging: false,
                  allowAutoScroll: false,
                  allowDrawingArrows: true,
                  darkSquareStyle: { backgroundColor: theme.dark },
                  lightSquareStyle: { backgroundColor: theme.light },
                  darkSquareNotationStyle: { color: theme.darkCoord, fontWeight: 600 },
                  lightSquareNotationStyle: { color: theme.lightCoord, fontWeight: 600 },
                }}
              />
            </div>
            <BoardResizeGrip sizePx={boardSizePx} onChangeSize={onChangeBoardSize} />
          </div>

          {/* Playback Toolbar */}
          <div
            style={{ maxWidth: `${boardSizePx}px` }}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#151921] p-1.5"
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={goStart}
                disabled={activeNode.id === tree.id}
                title="Inicio (Home)"
                className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goBack}
                disabled={!parentMap.get(activeNode.id)}
                title="Jugada anterior (←)"
                className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goForward}
                disabled={activeNode.children.length === 0}
                title="Siguiente jugada (→)"
                className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goEnd}
                disabled={activeNode.children.length === 0}
                title="Final de la rama (End)"
                className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              title="Girar tablero (F)"
              className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              Girar
            </button>
          </div>
        </div>

        {/* Right: ChessBase Notation Tree + Comment Inspector */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-slate-800/90 bg-[#151921] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Notación PGN y Árbol de Variantes
            </span>
            {activeMove && activeMove.nags.length > 0 && (
              <span className="text-xs font-medium text-amber-300">
                {activeMove.nags.map((n) => `${n} ${NAG_DESCRIPTIONS[n] ?? ''}`).join(' · ')}
              </span>
            )}
          </div>

          <div className="min-h-[300px] max-h-[55vh] flex-1 overflow-y-auto rounded-xl border border-slate-800 bg-[#0d1017] p-4 leading-relaxed">
            {tree.introComment && (
              <p className="mb-3 rounded-lg border border-slate-800 bg-[#141923] p-2.5 text-xs italic text-slate-300">
                {tree.introComment}
              </p>
            )}

            {tree.children.length > 0 ? (
              <div>
                {renderLineSequence(tree.children[0], 0, true)}
                {tree.children.slice(1).map((altRoot) => (
                  <div
                    key={altRoot.id}
                    className="my-2 ml-3 rounded-lg border-l-2 border-purple-500/40 bg-purple-500/[0.06] px-2.5 py-1.5 text-xs"
                  >
                    <span className="mr-1 font-mono-chess text-purple-400">(</span>
                    {renderLineSequence(altRoot, 1, true)}
                    <span className="font-mono-chess text-purple-400">)</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Sin jugadas registradas.</p>
            )}
          </div>

          {/* Active Move Comment Box */}
          <div className="rounded-xl border border-slate-800 bg-[#0d1017] p-4">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <MessageSquareText className="h-3.5 w-3.5 text-emerald-400" />
              Comentario de la posición actual
            </div>
            <div className="max-h-40 overflow-y-auto text-sm leading-relaxed text-slate-200">
              {activeComment ? (
                <p className="whitespace-pre-line">{activeComment}</p>
              ) : (
                <p className="text-xs italic text-slate-500">
                  Haz clic en cualquier jugada del árbol o usa ← / → para explorar variantes y
                  subvariantes.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
