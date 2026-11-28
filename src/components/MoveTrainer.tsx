import { Chess, type Square } from 'chess.js';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FlipVertical2,
  GitBranch,
  GraduationCap,
  Lightbulb,
  MessageSquareText,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { BOARD_THEMES } from '../lib/boardThemes';
import { NAG_DESCRIPTIONS } from '../lib/pgnParser';
import { soundEngine } from '../lib/sound';
import { formatIntervalEs } from '../lib/srs';
import type {
  AppDatabase,
  AppSettings,
  BoardArrow,
  ParsedMove,
  PlayerColor,
  TrainerMode,
  TrainingSessionConfig,
} from '../types/chess';
import { BoardResizeGrip, BoardSizeControls, DEFAULT_BOARD_SIZE } from './BoardResizer';

interface MoveTrainerProps {
  db: AppDatabase;
  session: TrainingSessionConfig;
  settings: AppSettings;
  onExit: (sessionAccuracy: number | null) => void;
  onToggleMute: () => void;
  onChangeBoardSize: (sizePx: number) => void;
  onCompleteLearn: (lineId: string, side: PlayerColor) => { intervalHours: number };
  onCompleteReview: (
    lineId: string,
    side: PlayerColor,
    outcome: {
      mistakes: number;
      usedReveal: boolean;
      usedHint: boolean;
      userMovesCount: number;
    }
  ) => {
    passed: boolean;
    nextIntervalHours: number;
    shouldRequeue: boolean;
  };
}

interface LineCompletionBanner {
  mode: TrainerMode;
  passed: boolean;
  mistakes: number;
  usedReveal: boolean;
  nextIntervalHours: number;
  requeued: boolean;
}

interface PendingPromotion {
  from: string;
  to: string;
  color: 'w' | 'b';
}

export function MoveTrainer({
  db,
  session,
  settings,
  onExit,
  onToggleMute,
  onChangeBoardSize,
  onCompleteLearn,
  onCompleteReview,
}: MoveTrainerProps) {
  const [mode, setMode] = useState<TrainerMode>(session.mode);
  const [trainColorOverride, setTrainColorOverride] = useState<PlayerColor | null>(
    session.trainAsColor ?? null
  );
  const [queue, setQueue] = useState<string[]>(() => [...session.lineIds]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [requeueCounts, setRequeueCounts] = useState<Record<string, number>>({});
  const [sessionFinished, setSessionFinished] = useState(false);

  // Per-line state
  const [plyIndex, setPlyIndex] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [hintActive, setHintActive] = useState(false);
  const [revealActive, setRevealActive] = useState(false);
  const [usedHintThisLine, setUsedHintThisLine] = useState(false);
  const [usedRevealThisLine, setUsedRevealThisLine] = useState(false);
  const [lineMistakes, setLineMistakes] = useState(0);
  const [errorSquare, setErrorSquare] = useState<string | null>(null);
  const [shakeBoard, setShakeBoard] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [completionBanner, setCompletionBanner] = useState<LineCompletionBanner | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [manualFlip, setManualFlip] = useState(false);
  const [learnAutoReplyArmed, setLearnAutoReplyArmed] = useState(true);
  const [autoAdvancePaused, setAutoAdvancePaused] = useState(false);

  // Session aggregate stats
  const [sessionCorrectMoves, setSessionCorrectMoves] = useState(0);
  const [sessionTotalAttempts, setSessionTotalAttempts] = useState(0);
  const [sessionCleanLines, setSessionCleanLines] = useState(0);
  const [sessionCompletedLines, setSessionCompletedLines] = useState(0);

  const moveListContainerRef = useRef<HTMLDivElement>(null);

  const currentLineId = queue[queueIdx];
  const currentLine = currentLineId ? db.lines[currentLineId] : undefined;
  const currentCourse = currentLine ? db.courses[currentLine.courseId] : undefined;
  const currentChapter = currentLine ? db.chapters[currentLine.chapterId] : undefined;

  const userColorLong: PlayerColor = trainColorOverride ?? currentCourse?.color ?? 'white';
  const userColorShort: 'w' | 'b' = userColorLong === 'white' ? 'w' : 'b';
  const boardOrientation: 'white' | 'black' = manualFlip
    ? userColorLong === 'white'
      ? 'black'
      : 'white'
    : userColorLong;

  const currentFen = useMemo(() => {
    if (!currentLine) return 'start';
    if (plyIndex === 0) return currentLine.startFen;
    return currentLine.moves[Math.min(plyIndex, currentLine.moves.length) - 1].fenAfter;
  }, [currentLine, plyIndex]);

  const lastMove: ParsedMove | null = useMemo(() => {
    if (!currentLine || plyIndex === 0) return null;
    return currentLine.moves[Math.min(plyIndex, currentLine.moves.length) - 1] ?? null;
  }, [currentLine, plyIndex]);

  const nextMove: ParsedMove | null = useMemo(() => {
    if (!currentLine || plyIndex >= currentLine.moves.length) return null;
    return currentLine.moves[plyIndex];
  }, [currentLine, plyIndex]);

  const isLineFinished = Boolean(currentLine && plyIndex >= currentLine.moves.length);
  const isUserTurn = Boolean(nextMove && nextMove.color === userColorShort);

  const userMovesTotalInLine = useMemo(() => {
    if (!currentLine) return 0;
    return currentLine.moves.filter((m) => m.color === userColorShort).length;
  }, [currentLine, userColorShort]);

  const sessionAccuracy = useMemo(() => {
    if (sessionTotalAttempts === 0) return null;
    return Math.round((sessionCorrectMoves / sessionTotalAttempts) * 100);
  }, [sessionCorrectMoves, sessionTotalAttempts]);

  // Reset per-line state helper
  const resetCurrentLine = useCallback((nextMode?: TrainerMode) => {
    setPlyIndex(0);
    setSelectedSquare(null);
    setHintActive(false);
    setRevealActive(false);
    setUsedHintThisLine(false);
    setUsedRevealThisLine(false);
    setLineMistakes(0);
    setErrorSquare(null);
    setFeedback(null);
    setCompletionBanner(null);
    setPendingPromotion(null);
    setLearnAutoReplyArmed(true);
    setAutoAdvancePaused(false);
    if (nextMode) setMode(nextMode);
  }, []);

  // Scroll only inside the move list container (never scroll the page/board)
  useEffect(() => {
    const el = moveListContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [plyIndex]);

  const playMoveSound = useCallback((move: ParsedMove) => {
    if (move.isCheck || move.isCheckmate) {
      soundEngine.play('check');
    } else if (move.isCapture) {
      soundEngine.play('capture');
    } else {
      soundEngine.play('move');
    }
  }, []);

  // Handle completing the final move of the current line
  const finalizeLine = useCallback(
    (finalMistakes: number, finalUsedReveal: boolean, finalUsedHint: boolean) => {
      if (!currentLine || completionBanner) return;
      soundEngine.play('complete');

      if (mode === 'learn') {
        const { intervalHours } = onCompleteLearn(currentLine.id, userColorLong);
        setSessionCompletedLines((n) => n + 1);
        setCompletionBanner({
          mode: 'learn',
          passed: true,
          mistakes: 0,
          usedReveal: false,
          nextIntervalHours: intervalHours,
          requeued: false,
        });
      } else {
        const res = onCompleteReview(currentLine.id, userColorLong, {
          mistakes: finalMistakes,
          usedReveal: finalUsedReveal,
          usedHint: finalUsedHint,
          userMovesCount: userMovesTotalInLine,
        });
        setSessionCompletedLines((n) => n + 1);
        if (res.passed) {
          setSessionCleanLines((n) => n + 1);
        }

        // Requeue at end of session if mistakes occurred (cap at 2 requeues per line)
        let requeued = false;
        const alreadyRequeued = requeueCounts[currentLine.id] ?? 0;
        if (res.shouldRequeue && alreadyRequeued < 2) {
          requeued = true;
          setRequeueCounts((prev) => ({ ...prev, [currentLine.id]: alreadyRequeued + 1 }));
          setQueue((prev) => [...prev, currentLine.id]);
        }

        setCompletionBanner({
          mode: 'review',
          passed: res.passed,
          mistakes: finalMistakes,
          usedReveal: finalUsedReveal,
          nextIntervalHours: res.nextIntervalHours,
          requeued,
        });
      }
    },
    [
      completionBanner,
      currentLine,
      mode,
      onCompleteLearn,
      onCompleteReview,
      requeueCounts,
      userColorLong,
      userMovesTotalInLine,
    ]
  );

  // Opponent auto-reply effect
  useEffect(() => {
    if (!currentLine || isLineFinished || completionBanner || !nextMove) return;

    const shouldAutoPlay =
      (mode === 'review' && nextMove.color !== userColorShort) ||
      (mode === 'learn' && learnAutoReplyArmed && nextMove.color !== userColorShort);

    if (!shouldAutoPlay) return;

    // If it's the very first move of the line (e.g. White's 1st move when studying as Black),
    // execute it almost immediately (140ms) so the user never has to move White's piece manually.
    const delayMs = plyIndex === 0 ? 140 : settings.autoReplyDelayMs;

    const timer = window.setTimeout(() => {
      playMoveSound(nextMove);
      const nextPly = plyIndex + 1;
      setPlyIndex(nextPly);
      setSelectedSquare(null);
      setHintActive(false);
      setRevealActive(false);
      setLearnAutoReplyArmed(false);

      if (nextPly >= currentLine.moves.length) {
        finalizeLine(lineMistakes, usedRevealThisLine, usedHintThisLine);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    completionBanner,
    currentLine,
    finalizeLine,
    isLineFinished,
    learnAutoReplyArmed,
    lineMistakes,
    mode,
    nextMove,
    playMoveSound,
    plyIndex,
    settings.autoReplyDelayMs,
    usedHintThisLine,
    usedRevealThisLine,
    userColorShort,
  ]);

  // Execute a user-attempted move on the board (drag or click)
  const executeMoveAttempt = useCallback(
    (from: string, to: string, promotionChoice?: string): boolean => {
      if (!currentLine || !nextMove || isLineFinished || completionBanner) return false;

      // In Review mode, only allow moves on user's turn
      if (mode === 'review' && nextMove.color !== userColorShort) return false;

      // Validate legal chess move first
      const chess = new Chess(currentFen);
      const legalMoves = chess.moves({ square: from as Square, verbose: true });
      const matchingLegal = legalMoves.filter((m) => m.to === to);
      if (matchingLegal.length === 0) {
        return false;
      }

      // Check pawn promotion
      const isPromotionMove = matchingLegal.some((m) => Boolean(m.promotion));
      if (isPromotionMove && !promotionChoice) {
        if (nextMove.from === from && nextMove.to === to) {
          setPendingPromotion({ from, to, color: nextMove.color });
          return false;
        }
      }

      const promo = promotionChoice ?? (isPromotionMove ? 'q' : undefined);
      const matchesExpected =
        nextMove.from === from &&
        nextMove.to === to &&
        (!nextMove.promotion || nextMove.promotion === promo);

      if (matchesExpected) {
        playMoveSound(nextMove);
        const nextPly = plyIndex + 1;
        setPlyIndex(nextPly);
        setSelectedSquare(null);
        setHintActive(false);
        setRevealActive(false);
        setPendingPromotion(null);
        setErrorSquare(null);

        if (mode === 'review') {
          setSessionCorrectMoves((n) => n + 1);
          setSessionTotalAttempts((n) => n + 1);
          setFeedback({
            type: 'success',
            text: `¡Correcto! ${nextMove.san}`,
          });
        } else {
          setFeedback({
            type: 'info',
            text: `Jugada aprendida: ${nextMove.san}`,
          });
          // If the next move belongs to the opponent, auto-play it smoothly
          const followingMove = currentLine.moves[nextPly];
          if (followingMove && followingMove.color !== userColorShort) {
            setLearnAutoReplyArmed(true);
          }
        }

        if (nextPly >= currentLine.moves.length) {
          finalizeLine(lineMistakes, usedRevealThisLine, usedHintThisLine);
        }
        return true;
      }

      // Wrong move!
      soundEngine.play('error');
      setSelectedSquare(null);
      setPendingPromotion(null);
      setErrorSquare(to);
      setShakeBoard(true);
      window.setTimeout(() => setShakeBoard(false), 360);
      window.setTimeout(() => setErrorSquare(null), 650);

      if (mode === 'review') {
        setLineMistakes((n) => n + 1);
        setSessionTotalAttempts((n) => n + 1);
        setFeedback({
          type: 'error',
          text: 'Jugada incorrecta — intenta de nuevo o usa una pista.',
        });
      } else {
        setFeedback({
          type: 'error',
          text: `Sigue la flecha verde (${nextMove.san}) para memorizar la línea.`,
        });
      }
      return false;
    },
    [
      completionBanner,
      currentFen,
      currentLine,
      finalizeLine,
      isLineFinished,
      lineMistakes,
      mode,
      nextMove,
      playMoveSound,
      plyIndex,
      usedHintThisLine,
      usedRevealThisLine,
      userColorShort,
    ]
  );

  // Compute legal destination squares for click-to-click selection
  const legalTargetsForSelected = useMemo(() => {
    if (!selectedSquare || !currentLine || isLineFinished) return new Map<string, boolean>();
    const map = new Map<string, boolean>();
    try {
      const chess = new Chess(currentFen);
      const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
      for (const m of moves) {
        map.set(m.to, m.isCapture() || m.isEnPassant());
      }
    } catch {
      // ignore
    }
    return map;
  }, [currentFen, currentLine, isLineFinished, selectedSquare]);

  const handleSquareClick = useCallback(
    ({ square }: { piece: { pieceType: string } | null; square: string }) => {
      if (!currentLine || !nextMove || isLineFinished || completionBanner) return;
      if (mode === 'review' && nextMove.color !== userColorShort) return;

      // If clicking a legal target from selected square -> execute move
      if (selectedSquare && legalTargetsForSelected.has(square)) {
        executeMoveAttempt(selectedSquare, square);
        return;
      }

      // Otherwise check if the clicked square holds a movable piece
      try {
        const chess = new Chess(currentFen);
        const pieceAtSq = chess.get(square as Square);
        const allowedColor = mode === 'review' ? userColorShort : nextMove.color;
        if (pieceAtSq && pieceAtSq.color === allowedColor) {
          setSelectedSquare(square === selectedSquare ? null : square);
        } else {
          setSelectedSquare(null);
        }
      } catch {
        setSelectedSquare(null);
      }
    },
    [
      completionBanner,
      currentFen,
      currentLine,
      executeMoveAttempt,
      isLineFinished,
      legalTargetsForSelected,
      mode,
      nextMove,
      selectedSquare,
      userColorShort,
    ]
  );

  const handleHint = useCallback(() => {
    if (!nextMove || isLineFinished) return;
    soundEngine.play('hint');
    setHintActive(true);
    setUsedHintThisLine(true);
    setFeedback({
      type: 'info',
      text: `Pista: mueve la pieza ubicada en ${nextMove.from.toUpperCase()}.`,
    });
  }, [isLineFinished, nextMove]);

  const handleReveal = useCallback(() => {
    if (!nextMove || isLineFinished) return;
    soundEngine.play('hint');
    setRevealActive(true);
    setUsedRevealThisLine(true);
    setFeedback({
      type: 'info',
      text: `Jugada correcta: ${nextMove.san} (${nextMove.from} → ${nextMove.to})`,
    });
  }, [isLineFinished, nextMove]);

  // Find the next line in the same chapter (or next chapter in the course) so that when
  // the user finishes a single chosen variation, they can optionally continue manually.
  const manualNextLine = useMemo(() => {
    if (!currentLine || !currentChapter || !currentCourse) return null;
    if (queueIdx + 1 < queue.length) return null;

    const chLines = currentChapter.lineIds
      .map((id) => db.lines[id])
      .filter((l): l is NonNullable<typeof l> => Boolean(l))
      .sort((a, b) => (a.isMainLine === b.isMainLine ? 0 : a.isMainLine ? -1 : 1));

    const idxInChapter = chLines.findIndex((l) => l.id === currentLine.id);
    if (idxInChapter !== -1 && idxInChapter + 1 < chLines.length) {
      const next = chLines[idxInChapter + 1];
      return {
        line: next,
        label: next.branchLabel,
        isNextChapter: false,
      };
    }

    // If this was the last line of the chapter, check the next chapter in the same course
    const chIdx = currentCourse.chapterIds.indexOf(currentChapter.id);
    if (chIdx !== -1 && chIdx + 1 < currentCourse.chapterIds.length) {
      const nextChapter = db.chapters[currentCourse.chapterIds[chIdx + 1]];
      if (nextChapter) {
        const nextChLines = nextChapter.lineIds
          .map((id) => db.lines[id])
          .filter((l): l is NonNullable<typeof l> => Boolean(l))
          .sort((a, b) => (a.isMainLine === b.isMainLine ? 0 : a.isMainLine ? -1 : 1));
        if (nextChLines.length > 0) {
          return {
            line: nextChLines[0],
            label: `${nextChapter.title} · ${nextChLines[0].branchLabel}`,
            isNextChapter: true,
          };
        }
      }
    }

    return null;
  }, [currentChapter, currentCourse, currentLine, db.chapters, db.lines, queue.length, queueIdx]);

  const handleContinueToManualNext = useCallback(() => {
    if (!manualNextLine) return;
    const nextId = manualNextLine.line.id;
    setQueue((prev) => [...prev, nextId]);
    setQueueIdx(queue.length);
    setManualFlip(false);
    setAutoAdvancePaused(false);
    resetCurrentLine(mode);
  }, [manualNextLine, mode, queue.length, resetCurrentLine]);

  const handleAdvanceToNextLine = useCallback(() => {
    if (queueIdx + 1 < queue.length) {
      setQueueIdx((idx) => idx + 1);
      setManualFlip(false);
      setAutoAdvancePaused(false);
      resetCurrentLine(session.mode);
    } else {
      setSessionFinished(true);
    }
  }, [queue.length, queueIdx, resetCurrentLine, session.mode]);

  // Automatically advance to the next variation of the chapter after completing a line
  useEffect(() => {
    if (!completionBanner || autoAdvancePaused) return;
    if (queueIdx + 1 >= queue.length) return;

    const timer = window.setTimeout(() => {
      handleAdvanceToNextLine();
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [autoAdvancePaused, completionBanner, handleAdvanceToNextLine, queue.length, queueIdx]);

  // Learn mode stepping controls
  const handleLearnStepForward = useCallback(() => {
    if (!currentLine || !nextMove || isLineFinished) return;
    playMoveSound(nextMove);
    const nextPly = plyIndex + 1;
    const followingMove = currentLine.moves[nextPly];
    setLearnAutoReplyArmed(Boolean(followingMove && followingMove.color !== userColorShort));
    setPlyIndex(nextPly);
    setSelectedSquare(null);
    setFeedback(null);
    if (nextPly >= currentLine.moves.length) {
      finalizeLine(0, false, false);
    }
  }, [currentLine, finalizeLine, isLineFinished, nextMove, playMoveSound, plyIndex, userColorShort]);

  const handleLearnStepBack = useCallback(() => {
    if (mode !== 'learn' || plyIndex <= 0) return;
    setLearnAutoReplyArmed(false);
    setPlyIndex((p) => Math.max(0, p - 1));
    setSelectedSquare(null);
    setFeedback(null);
  }, [mode, plyIndex]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (completionBanner && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleAdvanceToNextLine();
        return;
      }
      if (mode === 'learn') {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleLearnStepForward();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleLearnStepBack();
        }
      } else if (mode === 'review' && !completionBanner) {
        if (e.key.toLowerCase() === 'h') {
          handleHint();
        }
      }
      if (e.key.toLowerCase() === 'f') {
        setManualFlip((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    completionBanner,
    handleAdvanceToNextLine,
    handleHint,
    handleLearnStepBack,
    handleLearnStepForward,
    mode,
  ]);

  // Compute custom board arrows
  const boardArrows: BoardArrow[] = useMemo(() => {
    const arrows: BoardArrow[] = [];

    // 1. PGN [%cal] arrows for the most recently played move
    if (lastMove && lastMove.arrows.length > 0) {
      arrows.push(...lastMove.arrows);
    }

    // 2. Learn mode guide arrow for the upcoming move
    if (mode === 'learn' && nextMove && !isLineFinished) {
      arrows.push({
        startSquare: nextMove.from,
        endSquare: nextMove.to,
        color:
          nextMove.color === userColorShort
            ? 'rgba(16, 185, 129, 0.88)'
            : 'rgba(56, 189, 248, 0.78)',
      });
    }

    // 3. Review mode "Ver jugada" reveal arrow
    if (mode === 'review' && revealActive && nextMove && !isLineFinished) {
      arrows.push({
        startSquare: nextMove.from,
        endSquare: nextMove.to,
        color: 'rgba(245, 158, 11, 0.92)',
      });
    }

    return arrows;
  }, [isLineFinished, lastMove, mode, nextMove, revealActive, userColorShort]);

  // Compute custom square styles
  const squareStyles: Record<string, React.CSSProperties> = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};

    // Last move highlight
    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: 'rgba(250, 204, 21, 0.24)' };
      styles[lastMove.to] = { backgroundColor: 'rgba(250, 204, 21, 0.36)' };
    }

    // PGN [%csl] square highlights
    if (lastMove && lastMove.highlights.length > 0) {
      for (const hl of lastMove.highlights) {
        styles[hl.square] = {
          ...(styles[hl.square] ?? {}),
          backgroundColor: hl.color,
        };
      }
    }

    // Learn mode subtle destination highlight
    if (mode === 'learn' && nextMove && !isLineFinished) {
      styles[nextMove.from] = {
        ...(styles[nextMove.from] ?? {}),
        boxShadow: 'inset 0 0 0 2px rgba(16, 185, 129, 0.75)',
      };
    }

    // Hint pulsing amber ring on expected origin square
    if (hintActive && nextMove && !isLineFinished) {
      styles[nextMove.from] = {
        ...(styles[nextMove.from] ?? {}),
        backgroundColor: 'rgba(245, 158, 11, 0.42)',
        animation: 'pulse-hint 1.2s ease-in-out infinite',
      };
    }

    // Selected square + legal move dots for click-to-click
    if (selectedSquare) {
      styles[selectedSquare] = {
        ...(styles[selectedSquare] ?? {}),
        backgroundColor: 'rgba(16, 185, 129, 0.42)',
      };
      legalTargetsForSelected.forEach((isCapture, sq) => {
        styles[sq] = {
          ...(styles[sq] ?? {}),
          background: isCapture
            ? 'radial-gradient(circle, rgba(16,185,129,0) 60%, rgba(16,185,129,0.58) 62%, rgba(16,185,129,0.58) 78%, rgba(16,185,129,0) 80%)'
            : 'radial-gradient(circle, rgba(15,23,42,0.42) 22%, transparent 25%)',
        };
      });
    }

    // Error flash square
    if (errorSquare) {
      styles[errorSquare] = {
        backgroundColor: 'rgba(244, 63, 94, 0.62)',
        boxShadow: 'inset 0 0 0 3px rgba(244, 63, 94, 0.95)',
      };
    }

    return styles;
  }, [
    errorSquare,
    hintActive,
    isLineFinished,
    lastMove,
    legalTargetsForSelected,
    mode,
    nextMove,
    selectedSquare,
  ]);

  // Build move pairs for clean algebraic notation display
  const moveRows = useMemo(() => {
    if (!currentLine) return [];
    const shownMoves =
      mode === 'learn' ? currentLine.moves : currentLine.moves.slice(0, plyIndex);
    const rows: Array<{
      moveNumber: number;
      white?: { move: ParsedMove; idx: number };
      black?: { move: ParsedMove; idx: number };
    }> = [];

    shownMoves.forEach((m, idx) => {
      if (m.color === 'w') {
        rows.push({ moveNumber: m.moveNumber, white: { move: m, idx } });
      } else {
        const lastRow = rows[rows.length - 1];
        if (lastRow && lastRow.moveNumber === m.moveNumber && !lastRow.black) {
          lastRow.black = { move: m, idx };
        } else {
          rows.push({ moveNumber: m.moveNumber, black: { move: m, idx } });
        }
      }
    });
    return rows;
  }, [currentLine, mode, plyIndex]);

  const activeComment = useMemo(() => {
    if (!currentLine) return '';
    if (plyIndex === 0) return currentLine.introComment;
    return lastMove?.comment ?? '';
  }, [currentLine, lastMove, plyIndex]);

  const theme = BOARD_THEMES[settings.boardTheme];

  // Session Finished Screen
  if (sessionFinished || !currentLine) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-12 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
          <Trophy className="h-9 w-9" />
        </div>
        <h1 className="mt-5 text-2xl font-extrabold text-white">¡Sesión completada!</h1>
        <p className="mt-2 text-sm text-slate-400">{session.title}</p>

        <div className="mt-6 grid w-full grid-cols-3 gap-3 rounded-2xl border border-slate-800 bg-[#151921] p-5">
          <div>
            <div className="text-2xl font-extrabold text-white">{sessionCompletedLines}</div>
            <div className="mt-0.5 text-xs text-slate-400">Líneas completadas</div>
          </div>
          <div className="border-x border-slate-800">
            <div className="text-2xl font-extrabold text-emerald-400">
              {sessionAccuracy !== null ? `${sessionAccuracy}%` : '100%'}
            </div>
            <div className="mt-0.5 text-xs text-slate-400">Precisión</div>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-amber-400">
              {session.mode === 'review' ? sessionCleanLines : sessionCompletedLines}
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              {session.mode === 'review' ? 'Sin errores' : 'Aprendidas'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onExit(sessionAccuracy)}
          className="mt-7 flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
        >
          Volver al Panel
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const lineProgressPct =
    currentLine.moves.length > 0
      ? Math.round((plyIndex / currentLine.moves.length) * 100)
      : 100;
  const boardSizePx = settings.boardSizePx || DEFAULT_BOARD_SIZE;

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-6 lg:py-6">
      {/* Top Bar of Trainer */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onExit(sessionAccuracy)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-[#151921] px-3 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Salir
          </button>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                  mode === 'learn'
                    ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                    : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                }`}
              >
                {mode === 'learn' ? (
                  <>
                    <GraduationCap className="h-3.5 w-3.5" /> Modo Aprender
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" /> Modo Repasar
                  </>
                )}
              </span>
              <span className="text-xs font-medium text-slate-400">
                Línea {queueIdx + 1} de {queue.length}
              </span>
              {mode === 'review' && (
                <span className="hidden rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] font-semibold text-slate-300 sm:inline">
                  Precisión:{' '}
                  <strong className="text-emerald-400">
                    {sessionAccuracy !== null ? `${sessionAccuracy}%` : '—'}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Side, Size & Mode Switchers */}
        <div className="flex flex-wrap items-center gap-2">
          <BoardSizeControls sizePx={boardSizePx} onChangeSize={onChangeBoardSize} />

          {/* Train as White / Black Switcher */}
          <div
            className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#151921] p-1"
            title="Elige qué bando entrenas en esta sesión SRS"
          >
            <button
              type="button"
              onClick={() => {
                setTrainColorOverride('white');
                setManualFlip(false);
                resetCurrentLine();
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                userColorLong === 'white'
                  ? 'bg-slate-100 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>♔</span>
              <span>Blancas</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTrainColorOverride('black');
                setManualFlip(false);
                resetCurrentLine();
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                userColorLong === 'black'
                  ? 'bg-slate-700 text-white shadow-sm ring-1 ring-slate-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>♚</span>
              <span>Negras</span>
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#151921] p-1">
            <button
              type="button"
              onClick={() => resetCurrentLine('learn')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'learn'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Aprender
            </button>
            <button
              type="button"
              onClick={() => resetCurrentLine('review')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'review'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Repasar
            </button>
          </div>
        </div>
      </div>

      {/* Main Responsive Split Grid */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_430px]">
        {/* Left: Chessboard Column (pinned static so the board never jumps vertically) */}
        <div className="flex flex-col items-center lg:sticky lg:top-20">
          {/* Board Status Strip (fixed height to prevent layout shifts) */}
          <div
            style={{ maxWidth: `${boardSizePx}px` }}
            className="mb-2 flex h-7 w-full items-center justify-between gap-2 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2 text-slate-300">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs ${
                  userColorLong === 'white'
                    ? 'border-slate-300/40 bg-slate-100 text-slate-900'
                    : 'border-slate-600 bg-slate-950 text-slate-100'
                }`}
              >
                {userColorLong === 'white' ? '♔' : '♚'}
              </span>
              <span className="truncate font-semibold text-white">
                {currentCourse?.title ?? 'Repertorio'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              {!isLineFinished && nextMove && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${
                    isUserTurn
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isUserTurn ? 'animate-pulse bg-emerald-400' : 'bg-slate-400'
                    }`}
                  />
                  {mode === 'learn'
                    ? isUserTurn
                      ? `Tu jugada (${userColorLong === 'white' ? 'Blancas' : 'Negras'}): ${nextMove.san}`
                      : `Rival: ${nextMove.san}`
                    : isUserTurn
                      ? `Tu turno (${userColorLong === 'white' ? 'Blancas' : 'Negras'})`
                      : 'Rival pensando...'}
                </span>
              )}
            </div>
          </div>

          {/* Interactive Board Wrapper (resizable via corner grip or +/- controls) */}
          <div
            style={{ maxWidth: `${boardSizePx}px` }}
            className={`relative aspect-square w-full touch-none select-none ${
              shakeBoard ? 'animate-board-shake' : ''
            }`}
          >
            <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-700/80 shadow-2xl shadow-black/60">
              <Chessboard
                options={{
                  id: 'chess-recall-board',
                  position: currentFen,
                  boardOrientation,
                  arrows: boardArrows,
                  squareStyles,
                  showNotation: settings.showCoordinates,
                  animationDurationInMs: 210,
                  allowDragging: !isLineFinished && !completionBanner,
                  allowAutoScroll: false,
                  allowDrawingArrows: true,
                  darkSquareStyle: { backgroundColor: theme.dark },
                  lightSquareStyle: { backgroundColor: theme.light },
                  darkSquareNotationStyle: { color: theme.darkCoord, fontWeight: 600 },
                  lightSquareNotationStyle: { color: theme.lightCoord, fontWeight: 600 },
                  canDragPiece: ({ piece }) => {
                    if (!nextMove || isLineFinished || completionBanner) return false;
                    const pieceColor = piece.pieceType.startsWith('w') ? 'w' : 'b';
                    if (mode === 'review') {
                      return nextMove.color === userColorShort && pieceColor === userColorShort;
                    }
                    return pieceColor === nextMove.color;
                  },
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!targetSquare || sourceSquare === targetSquare) return false;
                    return executeMoveAttempt(sourceSquare, targetSquare);
                  },
                  onSquareClick: handleSquareClick,
                }}
              />

              {/* Promotion Picker Overlay */}
              {pendingPromotion && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 backdrop-blur-[2px]">
                  <div className="rounded-2xl border border-slate-700 bg-[#151921] p-4 text-center shadow-2xl">
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-300">
                      Elige pieza de coronación
                    </p>
                    <div className="flex gap-2">
                      {(
                        [
                          { code: 'q', label: 'Dama', icon: pendingPromotion.color === 'w' ? '♕' : '♛' },
                          { code: 'r', label: 'Torre', icon: pendingPromotion.color === 'w' ? '♖' : '♜' },
                          { code: 'b', label: 'Alfil', icon: pendingPromotion.color === 'w' ? '♗' : '♝' },
                          { code: 'n', label: 'Caballo', icon: pendingPromotion.color === 'w' ? '♘' : '♞' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() =>
                            executeMoveAttempt(pendingPromotion.from, pendingPromotion.to, opt.code)
                          }
                          className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-800/90 px-4 py-2.5 transition-colors hover:border-emerald-400 hover:bg-emerald-500/20"
                        >
                          <span className="text-3xl">{opt.icon}</span>
                          <span className="mt-1 text-[11px] font-medium text-slate-300">
                            {opt.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <BoardResizeGrip sizePx={boardSizePx} onChangeSize={onChangeBoardSize} />
          </div>

          {/* Subtle Feedback Bar below board (fixed min-height to prevent shifts) */}
          <div style={{ maxWidth: `${boardSizePx}px` }} className="mt-2.5 min-h-[40px] w-full">
            {feedback ? (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : feedback.type === 'error'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                      : 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : feedback.type === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                ) : (
                  <Lightbulb className="h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-[#131720] px-3.5 py-2 text-xs text-slate-400">
                <span>
                  {mode === 'learn'
                    ? 'Juega la flecha verde en el tablero o usa ← / → para recorrer la línea.'
                    : 'Arrastra o haz clic en las piezas para responder la jugada exacta del repertorio.'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Side Panel */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-slate-800/90 bg-[#151921] p-4 sm:p-5">
          {/* Chapter & Line Info */}
          <div className="border-b border-slate-800/80 pb-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-white" title={currentChapter?.title}>
                  {currentChapter?.title ?? currentLine.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1 rounded bg-slate-800/90 px-2 py-0.5 font-medium text-slate-200">
                    {!currentLine.isMainLine && (
                      <GitBranch className="h-3 w-3 text-purple-400" />
                    )}
                    {currentLine.branchLabel}
                  </span>
                  {lineMistakes > 0 && mode === 'review' && (
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-400">
                      {lineMistakes} {lineMistakes === 1 ? 'fallo' : 'fallos'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Session & Line Progress Bars */}
            <div className="mt-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Progreso de la línea</span>
                <span className="font-mono-chess font-semibold text-slate-200">
                  {plyIndex}/{currentLine.moves.length} jugadas
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    mode === 'learn' ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${lineProgressPct}%` }}
                />
              </div>

              {queue.length > 1 && (
                <div className="flex items-center gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>Sesión:</span>
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className="h-full rounded-full bg-amber-400/80 transition-all duration-300"
                      style={{
                        width: `${Math.round(((queueIdx + (completionBanner ? 1 : 0)) / queue.length) * 100)}%`,
                      }}
                    />
                  </div>
                  <span>
                    {queueIdx + 1}/{queue.length}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Line Completion Banner */}
          {completionBanner && (
            <div
              className={`rounded-xl border p-4 ${
                completionBanner.passed
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : 'border-amber-500/40 bg-amber-500/10'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {completionBanner.passed ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                )}
                <div className="flex-1">
                  <div className="text-sm font-bold text-white">
                    {completionBanner.mode === 'learn'
                      ? '¡Línea aprendida!'
                      : completionBanner.passed
                        ? '¡Línea completada sin errores!'
                        : `Completada con ${completionBanner.mistakes} ${
                            completionBanner.mistakes === 1 ? 'fallo' : 'fallos'
                          }`}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {completionBanner.mode === 'learn'
                      ? `Añadida a tu sistema SRS. Primer repaso programado en ${formatIntervalEs(
                          completionBanner.nextIntervalHours
                        )}.`
                      : completionBanner.passed
                        ? `Intervalo SRS actualizado. Próximo repaso en ${formatIntervalEs(
                            completionBanner.nextIntervalHours
                          )}.`
                        : completionBanner.requeued
                          ? `Intervalo reiniciado a ${formatIntervalEs(
                              completionBanner.nextIntervalHours
                            )}. Se volverá a repasar al final de esta sesión.`
                          : `Intervalo ajustado a ${formatIntervalEs(
                              completionBanner.nextIntervalHours
                            )} para reforzar la memoria.`}
                  </p>
                </div>
              </div>

              {queueIdx + 1 < queue.length && !autoAdvancePaused && (
                <div className="mt-2.5 flex items-center justify-between rounded-lg bg-black/25 px-2.5 py-1.5 text-[11px] text-slate-300">
                  <span>
                    Pasando automáticamente a Línea {queueIdx + 2} de {queue.length}...
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoAdvancePaused(true)}
                    className="font-semibold text-amber-300 hover:text-amber-200"
                  >
                    Pausar
                  </button>
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {completionBanner.mode === 'learn' && (
                  <button
                    type="button"
                    onClick={() => resetCurrentLine('review')}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Practicar ahora
                  </button>
                )}

                {queueIdx + 1 < queue.length ? (
                  <button
                    type="button"
                    onClick={handleAdvanceToNextLine}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    {`Siguiente (Línea ${queueIdx + 2}/${queue.length})`}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <>
                    {manualNextLine && (
                      <button
                        type="button"
                        onClick={handleContinueToManualNext}
                        title={manualNextLine.label}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        <span className="truncate">
                          {manualNextLine.isNextChapter
                            ? 'Siguiente capítulo'
                            : `Siguiente: ${manualNextLine.label}`}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAdvanceToNextLine}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                        manualNextLine
                          ? 'border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                          : 'flex-1 bg-emerald-500 font-bold text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      Ver resumen
                      {!manualNextLine && <ArrowRight className="h-3.5 w-3.5" />}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Move List */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Jugadas
              </span>
              {lastMove && lastMove.nags.length > 0 && (
                <span className="text-[11px] font-medium text-amber-300">
                  {lastMove.nags.map((n) => `${n} ${NAG_DESCRIPTIONS[n] ?? ''}`).join(' · ')}
                </span>
              )}
            </div>

            <div
              ref={moveListContainerRef}
              className="font-mono-chess h-36 overflow-y-auto rounded-xl border border-slate-800/90 bg-[#0e1219] p-2.5 text-xs"
            >
              {moveRows.length === 0 ? (
                <div className="flex h-20 items-center justify-center text-slate-500">
                  {mode === 'review'
                    ? 'Realiza tu primera jugada en el tablero...'
                    : 'Inicio de la línea'}
                </div>
              ) : (
                <div className="space-y-1">
                  {moveRows.map((row) => (
                    <div
                      key={`${row.moveNumber}-${row.white?.idx ?? ''}-${row.black?.idx ?? ''}`}
                      className="grid grid-cols-[36px_1fr_1fr] items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-slate-800/40"
                    >
                      <span className="text-slate-500">{row.moveNumber}.</span>
                      {row.white ? (
                        <button
                          type="button"
                          disabled={mode !== 'learn'}
                          onClick={() => {
                            if (mode === 'learn') {
                              setLearnAutoReplyArmed(false);
                              setPlyIndex(row.white!.idx + 1);
                            }
                          }}
                          className={`rounded px-1.5 py-0.5 text-left transition-colors ${
                            plyIndex - 1 === row.white.idx
                              ? 'bg-emerald-500/25 font-bold text-emerald-300'
                              : row.white.idx < plyIndex
                                ? 'text-slate-200 hover:bg-slate-800'
                                : 'text-slate-500 hover:bg-slate-800/60'
                          }`}
                        >
                          {row.white.move.san}
                          {row.white.move.nags.length > 0 && (
                            <span className="ml-0.5 font-bold text-amber-400">
                              {row.white.move.nags.join('')}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span className="px-1.5 text-slate-600">...</span>
                      )}

                      {row.black ? (
                        <button
                          type="button"
                          disabled={mode !== 'learn'}
                          onClick={() => {
                            if (mode === 'learn') {
                              setLearnAutoReplyArmed(false);
                              setPlyIndex(row.black!.idx + 1);
                            }
                          }}
                          className={`rounded px-1.5 py-0.5 text-left transition-colors ${
                            plyIndex - 1 === row.black.idx
                              ? 'bg-emerald-500/25 font-bold text-emerald-300'
                              : row.black.idx < plyIndex
                                ? 'text-slate-200 hover:bg-slate-800'
                                : 'text-slate-500 hover:bg-slate-800/60'
                          }`}
                        >
                          {row.black.move.san}
                          {row.black.move.nags.length > 0 && (
                            <span className="ml-0.5 font-bold text-amber-400">
                              {row.black.move.nags.join('')}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* PGN Comment Box */}
          <div className="flex flex-1 flex-col rounded-xl border border-slate-800/90 bg-[#0e1219] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <MessageSquareText className="h-3.5 w-3.5 text-emerald-400" />
              Comentarios del PGN
            </div>
            <div className="max-h-40 flex-1 overflow-y-auto text-sm leading-relaxed text-slate-200">
              {activeComment ? (
                <p className="whitespace-pre-line">{activeComment}</p>
              ) : (
                <p className="text-xs italic text-slate-500">
                  {plyIndex === 0
                    ? 'Sin comentario introductorio para esta línea.'
                    : 'Sin anotaciones para esta jugada.'}
                </p>
              )}
            </div>
          </div>

          {/* Learn Mode Navigation Controls */}
          {mode === 'learn' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={plyIndex === 0}
                onClick={handleLearnStepBack}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>
              <button
                type="button"
                disabled={isLineFinished}
                onClick={handleLearnStepForward}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Review Mode Action Toolbar */}
          {mode === 'review' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isLineFinished || !isUserTurn}
                onClick={handleHint}
                title="Resaltar la casilla de origen (Tecla H)"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 py-2.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Lightbulb className="h-4 w-4" />
                Pista
              </button>
              <button
                type="button"
                disabled={isLineFinished || !isUserTurn}
                onClick={handleReveal}
                title="Mostrar flecha con la respuesta"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Eye className="h-4 w-4" />
                Ver jugada
              </button>
            </div>
          )}

          {/* Utility Row */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
            <button
              type="button"
              onClick={() => resetCurrentLine()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#10141c] py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reiniciar línea
            </button>

            <button
              type="button"
              onClick={() => setManualFlip((f) => !f)}
              title="Girar tablero (Tecla F)"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#10141c] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              Girar
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              title={settings.muted ? 'Activar sonido' : 'Silenciar'}
              className="flex items-center justify-center rounded-xl border border-slate-800 bg-[#10141c] px-3 py-2 text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              {settings.muted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
