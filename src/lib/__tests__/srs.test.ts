import { describe, expect, it } from 'vitest';
import {
  applyLearnCompletion,
  applyReviewCompletion,
  createInitialSRS,
  formatIntervalEs,
  getLineSrs,
  HOUR_MS,
  SRS_INTERVALS_HOURS,
  withUpdatedLineSrs,
} from '../srs';
import type { TrainableLine } from '../../types/chess';

describe('SRS engine', () => {
  it('progresses intervals on clean reviews and drops on mistakes', () => {
    const now = 1_700_000_000_000;
    const initial = createInitialSRS();
    expect(initial.status).toBe('new');

    // Complete learn mode -> scheduled in 4 hours
    const learned = applyLearnCompletion(initial, now);
    expect(learned.nextSrs.status).toBe('learning');
    expect(learned.nextSrs.nextReviewAt).toBe(now + 4 * HOUR_MS);

    // Clean review #1 -> level 1 (1 day = 24h)
    const r1 = applyReviewCompletion(
      learned.nextSrs,
      { mistakes: 0, usedReveal: false, usedHint: false, userMovesCount: 5 },
      now + 5 * HOUR_MS
    );
    expect(r1.passed).toBe(true);
    expect(r1.shouldRequeue).toBe(false);
    expect(r1.nextSrs.level).toBe(1);
    expect(r1.nextIntervalHours).toBe(SRS_INTERVALS_HOURS[1]); // 24h

    // Clean reviews #2, #3, #4 -> level 4 (14 days, mastered)
    let state = r1.nextSrs;
    for (let i = 2; i <= 4; i++) {
      const res = applyReviewCompletion(
        state,
        { mistakes: 0, usedReveal: false, usedHint: false, userMovesCount: 5 },
        now + i * 24 * HOUR_MS
      );
      expect(res.nextSrs.level).toBe(i);
      state = res.nextSrs;
    }
    expect(state.status).toBe('mastered');
    expect(state.intervalHours).toBe(336); // 14 days

    // Mistake review -> drops interval, schedules soon, requeues
    const fail = applyReviewCompletion(
      state,
      { mistakes: 2, usedReveal: false, usedHint: true, userMovesCount: 5 },
      now + 100 * HOUR_MS
    );
    expect(fail.passed).toBe(false);
    expect(fail.shouldRequeue).toBe(true);
    expect(fail.nextSrs.status).toBe('learning');
    expect(fail.nextSrs.streak).toBe(0);
    expect(fail.nextSrs.lapses).toBe(1);
    expect(fail.nextIntervalHours).toBe(4);
  });

  it('formats intervals cleanly in Spanish', () => {
    expect(formatIntervalEs(4)).toBe('4 horas');
    expect(formatIntervalEs(24)).toBe('1 día');
    expect(formatIntervalEs(72)).toBe('3 días');
    expect(formatIntervalEs(720)).toBe('1 mes');
  });

  it('tracks independent SRS progress for white and black on the same line', () => {
    const now = 1_700_000_000_000;
    const baseLine: TrainableLine = {
      id: 'line_1',
      chapterId: 'chap_1',
      courseId: 'course_1',
      title: 'Test',
      branchLabel: 'Línea principal',
      isMainLine: true,
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      introComment: '',
      moves: [],
      srs: createInitialSRS(),
    };

    // Train as Black first
    const blackReview = applyReviewCompletion(
      getLineSrs(baseLine, 'black', 'white'),
      { mistakes: 0, usedReveal: false, usedHint: false, userMovesCount: 4 },
      now
    );
    const afterBlack = withUpdatedLineSrs(baseLine, 'black', blackReview.nextSrs, 'white');

    // Black SRS advances to level 1 while White remains 'new'
    expect(getLineSrs(afterBlack, 'black', 'white').level).toBe(1);
    expect(getLineSrs(afterBlack, 'black', 'white').status).toBe('review');
    expect(getLineSrs(afterBlack, 'white', 'white').status).toBe('new');
    expect(getLineSrs(afterBlack, 'white', 'white').level).toBe(0);
  });
});
