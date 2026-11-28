import type {
  AppDatabase,
  BoardTheme,
  Chapter,
  Course,
  ParsedMove,
  PgnTreeNode,
  PlayerColor,
  ReviewHistoryEntry,
  SRSState,
  SubVariation,
  TrainableLine,
} from '../types/chess';
import { DEFAULT_SETTINGS } from './storage';
import { supabase } from './supabase';

export type CloudSyncStatus = 'offline' | 'idle' | 'syncing' | 'synced' | 'error';

export function formatSupabaseError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const obj = err as { message?: string; details?: string; hint?: string; code?: string };
    const parts = [obj.message, obj.details, obj.hint].filter(Boolean);
    if (parts.length > 0) {
      return obj.code ? `[${obj.code}] ${parts.join(' — ')}` : parts.join(' — ');
    }
  }
  return 'Error desconocido al sincronizar con Supabase';
}

const CHUNK_SIZE = 100;

function chunkArray<T>(items: T[], size = CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Fetches the signed-in user's full AppDatabase from Supabase.
 * Returns `null` if the cloud account has no data yet (first login).
 */
export async function fetchCloudDatabase(userId: string): Promise<AppDatabase | null> {
  if (!supabase) return null;

  const [coursesRes, chaptersRes, linesRes, historyRes, settingsRes] = await Promise.all([
    supabase.from('courses').select('*').eq('user_id', userId),
    supabase.from('chapters').select('*').eq('user_id', userId),
    supabase.from('trainable_lines').select('*').eq('user_id', userId),
    supabase
      .from('review_history')
      .select('*')
      .eq('user_id', userId)
      .order('reviewed_at', { ascending: false })
      .limit(500),
    supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
  ]);

  if (coursesRes.error) throw coursesRes.error;
  if (chaptersRes.error) throw chaptersRes.error;
  if (linesRes.error) throw linesRes.error;
  if (historyRes.error) throw historyRes.error;
  if (settingsRes.error) throw settingsRes.error;

  const courseRows = coursesRes.data ?? [];
  const chapterRows = chaptersRes.data ?? [];
  const lineRows = linesRes.data ?? [];
  const historyRows = historyRes.data ?? [];
  const settingsRow = settingsRes.data;

  // Brand-new cloud account (nothing synced yet)
  if (courseRows.length === 0 && !settingsRow) {
    return null;
  }

  const courses: Record<string, Course> = {};
  for (const row of courseRows) {
    courses[row.id] = {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      color: (row.color === 'black' ? 'black' : 'white') as PlayerColor,
      createdAt: Number(row.created_at) || Date.now(),
      chapterIds: Array.isArray(row.chapter_ids) ? (row.chapter_ids as string[]) : [],
    };
  }

  const chapters: Record<string, Chapter> = {};
  for (const row of chapterRows) {
    chapters[row.id] = {
      id: row.id,
      courseId: row.course_id,
      index: Number(row.chapter_index) || 0,
      title: row.title,
      headers: (row.headers ?? {}) as Record<string, string>,
      startFen: row.start_fen,
      introComment: row.intro_comment ?? '',
      lineIds: Array.isArray(row.line_ids) ? (row.line_ids as string[]) : [],
      subVariations: Array.isArray(row.sub_variations)
        ? (row.sub_variations as SubVariation[])
        : [],
      moveTree: (row.move_tree ?? undefined) as PgnTreeNode | undefined,
    };
  }

  const lines: Record<string, TrainableLine> = {};
  for (const row of lineRows) {
    lines[row.id] = {
      id: row.id,
      chapterId: row.chapter_id,
      courseId: row.course_id,
      title: row.title,
      branchLabel: row.branch_label,
      isMainLine: Boolean(row.is_main_line),
      startFen: row.start_fen,
      introComment: row.intro_comment ?? '',
      moves: Array.isArray(row.moves) ? (row.moves as ParsedMove[]) : [],
      srs: row.srs as SRSState,
      srsByColor: (row.srs_by_color ?? undefined) as Record<PlayerColor, SRSState> | undefined,
    };
  }

  const history: ReviewHistoryEntry[] = (historyRows as Array<Record<string, unknown>>).map(
    (row) => ({
      id: String(row.id),
      lineId: String(row.line_id),
      courseId: String(row.course_id),
      color:
        row.color === 'black' || row.color === 'white' ? (row.color as PlayerColor) : undefined,
      timestamp: Number(row.reviewed_at) || Date.now(),
      mode: row.mode === 'learn' ? 'learn' : 'review',
      mistakes: Number(row.mistakes) || 0,
      usedReveal: Boolean(row.used_reveal),
      movesPlayed: Number(row.moves_played) || 0,
      passed: Boolean(row.passed),
    })
  );

  const settings = settingsRow
    ? {
        muted: Boolean(settingsRow.muted),
        autoReplyDelayMs: Number(settingsRow.auto_reply_delay_ms) || DEFAULT_SETTINGS.autoReplyDelayMs,
        boardTheme: (settingsRow.board_theme as BoardTheme) || DEFAULT_SETTINGS.boardTheme,
        showCoordinates:
          settingsRow.show_coordinates !== undefined
            ? Boolean(settingsRow.show_coordinates)
            : DEFAULT_SETTINGS.showCoordinates,
        boardSizePx: Number(settingsRow.board_size_px) || DEFAULT_SETTINGS.boardSizePx,
      }
    : { ...DEFAULT_SETTINGS };

  return {
    courses,
    chapters,
    lines,
    history,
    settings,
    seeded: true,
  };
}

/**
 * Syncs the current AppDatabase state to Supabase (upserting active records and removing deleted ones).
 */
export async function pushCloudDatabase(userId: string, db: AppDatabase): Promise<void> {
  if (!supabase) return;

  const nowIso = new Date().toISOString();

  // 1. Upsert user settings
  const settingsRes = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      muted: db.settings.muted,
      auto_reply_delay_ms: db.settings.autoReplyDelayMs,
      board_theme: db.settings.boardTheme,
      show_coordinates: db.settings.showCoordinates,
      board_size_px: db.settings.boardSizePx,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );
  if (settingsRes.error) throw settingsRes.error;

  // 2. Fetch existing IDs in cloud to delete removed courses/chapters/lines
  const [existingCoursesRes, existingChaptersRes, existingLinesRes] = await Promise.all([
    supabase.from('courses').select('id').eq('user_id', userId),
    supabase.from('chapters').select('id').eq('user_id', userId),
    supabase.from('trainable_lines').select('id').eq('user_id', userId),
  ]);

  if (existingCoursesRes.error) throw existingCoursesRes.error;
  if (existingChaptersRes.error) throw existingChaptersRes.error;
  if (existingLinesRes.error) throw existingLinesRes.error;

  const localCourseIds = new Set(Object.keys(db.courses));
  const localChapterIds = new Set(Object.keys(db.chapters));
  const localLineIds = new Set(Object.keys(db.lines));

  const deletedLineIds = ((existingLinesRes.data ?? []) as Array<{ id: string }>)
    .map((r) => r.id)
    .filter((id) => !localLineIds.has(id));
  const deletedChapterIds = ((existingChaptersRes.data ?? []) as Array<{ id: string }>)
    .map((r) => r.id)
    .filter((id) => !localChapterIds.has(id));
  const deletedCourseIds = ((existingCoursesRes.data ?? []) as Array<{ id: string }>)
    .map((r) => r.id)
    .filter((id) => !localCourseIds.has(id));

  // Delete bottom-up (lines -> chapters -> courses)
  for (const batch of chunkArray(deletedLineIds)) {
    const res = await supabase
      .from('trainable_lines')
      .delete()
      .eq('user_id', userId)
      .in('id', batch);
    if (res.error) throw res.error;
  }
  for (const batch of chunkArray(deletedChapterIds)) {
    const res = await supabase
      .from('chapters')
      .delete()
      .eq('user_id', userId)
      .in('id', batch);
    if (res.error) throw res.error;
  }
  for (const batch of chunkArray(deletedCourseIds)) {
    const res = await supabase
      .from('courses')
      .delete()
      .eq('user_id', userId)
      .in('id', batch);
    if (res.error) throw res.error;
  }

  // 3. Upsert top-down (courses -> chapters -> trainable_lines -> history)
  const coursePayloads = Object.values(db.courses).map((c) => ({
    id: c.id,
    user_id: userId,
    title: c.title,
    description: c.description,
    color: c.color,
    chapter_ids: c.chapterIds,
    created_at: c.createdAt,
    updated_at: nowIso,
  }));

  for (const batch of chunkArray(coursePayloads)) {
    const res = await supabase.from('courses').upsert(batch, { onConflict: 'user_id,id' });
    if (res.error) throw res.error;
  }

  const chapterPayloads = Object.values(db.chapters).map((ch) => ({
    id: ch.id,
    user_id: userId,
    course_id: ch.courseId,
    chapter_index: ch.index,
    title: ch.title,
    headers: ch.headers,
    start_fen: ch.startFen,
    intro_comment: ch.introComment,
    line_ids: ch.lineIds,
    sub_variations: ch.subVariations ?? [],
    move_tree: ch.moveTree ?? null,
    updated_at: nowIso,
  }));

  for (const batch of chunkArray(chapterPayloads)) {
    const res = await supabase.from('chapters').upsert(batch, { onConflict: 'user_id,id' });
    if (res.error) throw res.error;
  }

  const linePayloads = Object.values(db.lines).map((l) => ({
    id: l.id,
    user_id: userId,
    course_id: l.courseId,
    chapter_id: l.chapterId,
    title: l.title,
    branch_label: l.branchLabel,
    is_main_line: l.isMainLine,
    start_fen: l.startFen,
    intro_comment: l.introComment,
    moves: l.moves,
    srs: l.srs,
    srs_by_color: l.srsByColor ?? null,
    updated_at: nowIso,
  }));

  for (const batch of chunkArray(linePayloads)) {
    const res = await supabase.from('trainable_lines').upsert(batch, { onConflict: 'user_id,id' });
    if (res.error) throw res.error;
  }

  const historyPayloads = db.history.slice(0, 500).map((h) => ({
    id: h.id,
    user_id: userId,
    line_id: h.lineId,
    course_id: h.courseId,
    color: h.color ?? null,
    reviewed_at: h.timestamp,
    mode: h.mode,
    mistakes: h.mistakes,
    used_reveal: h.usedReveal,
    moves_played: h.movesPlayed,
    passed: h.passed,
  }));

  for (const batch of chunkArray(historyPayloads)) {
    const res = await supabase.from('review_history').upsert(batch, { onConflict: 'user_id,id' });
    if (res.error) throw res.error;
  }
}
