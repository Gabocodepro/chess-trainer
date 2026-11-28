import type { PlayerColor, SRSState, TrainableLine } from '../types/chess';

/**
 * Progressive base intervals in hours (Chessable-inspired + SM-2 ease scaling):
 * Level 0 -> 4 hours
 * Level 1 -> 1 day (24h)
 * Level 2 -> 3 days (72h)
 * Level 3 -> 7 days (168h)
 * Level 4 -> 14 days (336h)
 * Level 5 -> 30 days (720h)
 * Level 6 -> 60 days (1440h)
 */
export const SRS_INTERVALS_HOURS = [4, 24, 72, 168, 336, 720, 1440];

export const HOUR_MS = 60 * 60 * 1000;

export function createInitialSRS(): SRSState {
  return {
    status: 'new',
    level: 0,
    intervalHours: 0,
    easeFactor: 2.5,
    nextReviewAt: null,
    lastReviewedAt: null,
    streak: 0,
    lapses: 0,
    totalReviews: 0,
    correctMoves: 0,
    totalMoveAttempts: 0,
  };
}

/**
 * Retrieves the SRS state for a line under a given training side ('white' | 'black').
 * Backward-compatible with lines created before dual-side SRS existed.
 */
export function getLineSrs(
  line: TrainableLine,
  side?: PlayerColor,
  courseDefaultColor: PlayerColor = 'white'
): SRSState {
  const targetColor = side ?? courseDefaultColor;
  if (line.srsByColor?.[targetColor]) {
    return line.srsByColor[targetColor];
  }
  if (targetColor === courseDefaultColor) {
    return line.srs;
  }
  return createInitialSRS();
}

/**
 * Returns a new TrainableLine with updated SRS state for the specified side,
 * keeping `line.srs` synchronized whenever updating the course's active color.
 */
export function withUpdatedLineSrs(
  line: TrainableLine,
  side: PlayerColor,
  nextSrs: SRSState,
  courseDefaultColor: PlayerColor
): TrainableLine {
  const existingWhite = getLineSrs(line, 'white', courseDefaultColor);
  const existingBlack = getLineSrs(line, 'black', courseDefaultColor);
  const srsByColor: Record<PlayerColor, SRSState> = {
    white: side === 'white' ? nextSrs : existingWhite,
    black: side === 'black' ? nextSrs : existingBlack,
  };
  return {
    ...line,
    srs: srsByColor[courseDefaultColor],
    srsByColor,
  };
}

export function isSrsDue(srs: SRSState, now = Date.now()): boolean {
  if (srs.status === 'new') return false;
  if (srs.nextReviewAt === null) return true;
  return srs.nextReviewAt <= now;
}

export function isLineDue(
  line: TrainableLine,
  now = Date.now(),
  side?: PlayerColor,
  courseDefaultColor: PlayerColor = 'white'
): boolean {
  const srs = side ? getLineSrs(line, side, courseDefaultColor) : line.srs;
  return isSrsDue(srs, now);
}

export function isLineLearned(
  line: TrainableLine,
  side?: PlayerColor,
  courseDefaultColor: PlayerColor = 'white'
): boolean {
  const srs = side ? getLineSrs(line, side, courseDefaultColor) : line.srs;
  return srs.status !== 'new';
}

export function getLineAccuracy(
  line: TrainableLine,
  side?: PlayerColor,
  courseDefaultColor: PlayerColor = 'white'
): number | null {
  const srs = side ? getLineSrs(line, side, courseDefaultColor) : line.srs;
  if (srs.totalMoveAttempts === 0) return null;
  return Math.round((srs.correctMoves / srs.totalMoveAttempts) * 100);
}

/**
 * Called when the user finishes walking through a line in Learn mode.
 * Marks the line as learned and schedules its first SRS review (4 hours later, or ready to review).
 */
export function applyLearnCompletion(
  srs: SRSState,
  now = Date.now(),
  scheduleImmediate = false
): { nextSrs: SRSState; intervalHours: number } {
  // If already learned/reviewed, preserve its SRS progress and just update lastReviewedAt
  if (srs.status !== 'new') {
    return {
      nextSrs: {
        ...srs,
        lastReviewedAt: now,
      },
      intervalHours: srs.intervalHours || SRS_INTERVALS_HOURS[0],
    };
  }

  const intervalHours = scheduleImmediate ? 0 : SRS_INTERVALS_HOURS[0];
  return {
    nextSrs: {
      ...srs,
      status: 'learning',
      level: 0,
      intervalHours: SRS_INTERVALS_HOURS[0],
      nextReviewAt: scheduleImmediate ? now : now + intervalHours * HOUR_MS,
      lastReviewedAt: now,
    },
    intervalHours,
  };
}

export interface ReviewOutcome {
  mistakes: number;
  usedReveal: boolean;
  usedHint: boolean;
  userMovesCount: number;
}

/**
 * Updates SRS state after completing a line in Review mode.
 */
export function applyReviewCompletion(
  srs: SRSState,
  outcome: ReviewOutcome,
  now = Date.now()
): {
  nextSrs: SRSState;
  passed: boolean;
  nextIntervalHours: number;
  shouldRequeue: boolean;
} {
  const { mistakes, usedReveal, usedHint, userMovesCount } = outcome;
  const passedClean = mistakes === 0 && !usedReveal;
  const attemptsThisRun = Math.max(userMovesCount, 1) + mistakes;
  const correctThisRun = Math.max(userMovesCount - (usedReveal ? 1 : 0), 0);

  if (passedClean) {
    // Advance interval
    const nextLevel = srs.status === 'new' ? 1 : srs.level + 1;
    let nextIntervalHours: number;

    if (nextLevel < SRS_INTERVALS_HOURS.length) {
      nextIntervalHours = SRS_INTERVALS_HOURS[nextLevel];
    } else {
      const prevHours = srs.intervalHours || SRS_INTERVALS_HOURS[SRS_INTERVALS_HOURS.length - 1];
      nextIntervalHours = Math.round(prevHours * srs.easeFactor);
    }

    // Slightly smaller ease boost if a hint was used
    const easeDelta = usedHint ? 0.02 : 0.1;
    const nextEase = Math.min(2.8, Number((srs.easeFactor + easeDelta).toFixed(2)));
    const nextStatus = nextLevel >= 4 ? 'mastered' : 'review';

    return {
      nextSrs: {
        ...srs,
        status: nextStatus,
        level: nextLevel,
        intervalHours: nextIntervalHours,
        easeFactor: nextEase,
        nextReviewAt: now + nextIntervalHours * HOUR_MS,
        lastReviewedAt: now,
        streak: srs.streak + 1,
        totalReviews: srs.totalReviews + 1,
        correctMoves: srs.correctMoves + correctThisRun,
        totalMoveAttempts: srs.totalMoveAttempts + attemptsThisRun,
      },
      passed: true,
      nextIntervalHours,
      shouldRequeue: false,
    };
  }

  // Mistakes or reveal: reduce interval & schedule soon + requeue in current session
  const penaltySteps = mistakes >= 2 || usedReveal ? 2 : 1;
  const nextLevel = Math.max(0, srs.level - penaltySteps);
  const nextIntervalHours = SRS_INTERVALS_HOURS[0]; // 4 hours
  const nextEase = Math.max(1.3, Number((srs.easeFactor - 0.2).toFixed(2)));

  return {
    nextSrs: {
      ...srs,
      status: 'learning',
      level: nextLevel,
      intervalHours: nextIntervalHours,
      easeFactor: nextEase,
      nextReviewAt: now + nextIntervalHours * HOUR_MS,
      lastReviewedAt: now,
      streak: 0,
      lapses: srs.lapses + 1,
      totalReviews: srs.totalReviews + 1,
      correctMoves: srs.correctMoves + correctThisRun,
      totalMoveAttempts: srs.totalMoveAttempts + attemptsThisRun,
    },
    passed: false,
    nextIntervalHours,
    shouldRequeue: true,
  };
}

export function formatIntervalEs(hours: number): string {
  if (hours <= 0) return 'Ahora';
  if (hours < 24) {
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  const days = Math.round(hours / 24);
  if (days === 1) return '1 día';
  if (days < 30) return `${days} días`;
  const months = Math.round(days / 30);
  return months === 1 ? '1 mes' : `${months} meses`;
}

export function formatDueStatusEs(
  line: TrainableLine,
  now = Date.now(),
  side?: PlayerColor,
  courseDefaultColor: PlayerColor = 'white'
): string {
  const srs = side ? getLineSrs(line, side, courseDefaultColor) : line.srs;
  if (srs.status === 'new') return 'Nueva';
  if (srs.nextReviewAt === null) return 'Pendiente hoy';

  const diffMs = srs.nextReviewAt - now;
  if (diffMs <= 0) {
    const overdueHours = Math.floor(Math.abs(diffMs) / HOUR_MS);
    if (overdueHours < 1) return 'Pendiente ahora';
    if (overdueHours < 24) return `Pendiente (hace ${overdueHours}h)`;
    const overdueDays = Math.floor(overdueHours / 24);
    return `Pendiente (hace ${overdueDays}d)`;
  }

  const remainingHours = Math.ceil(diffMs / HOUR_MS);
  if (remainingHours < 24) {
    return remainingHours === 1 ? 'En 1 hora' : `En ${remainingHours} horas`;
  }
  const remainingDays = Math.round(diffMs / (24 * HOUR_MS));
  return remainingDays === 1 ? 'En 1 día' : `En ${remainingDays} días`;
}

export function getMasteryPercent(
  lines: TrainableLine[],
  side?: PlayerColor,
  courseDefaultColor: PlayerColor = 'white'
): number {
  if (lines.length === 0) return 0;
  // Each line contributes up to 100% at level >= 4 (mastered)
  const score = lines.reduce((sum, l) => {
    const srs = side ? getLineSrs(l, side, courseDefaultColor) : l.srs;
    if (srs.status === 'new') return sum;
    return sum + Math.min(1, (srs.level + 0.5) / 4.5);
  }, 0);
  return Math.round((score / lines.length) * 100);
}
