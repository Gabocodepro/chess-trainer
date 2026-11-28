import { SAMPLE_COURSES } from '../data/samplePgns';
import type {
  AppDatabase,
  AppSettings,
  Chapter,
  Course,
  PlayerColor,
  TrainableLine,
} from '../types/chess';
import { parsePgnText, type ParsedChapterDraft } from './pgnParser';
import { createInitialSRS, HOUR_MS } from './srs';

const DB_NAME = 'ChessRecallDB';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const STATE_KEY = 'app_database_v1';
const LS_FALLBACK_KEY = 'chess_recall_db_fallback_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  muted: false,
  autoReplyDelayMs: 420,
  boardTheme: 'slate',
  showCoordinates: true,
  boardSizePx: 540,
};

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildCourseEntities(params: {
  title: string;
  description: string;
  color: PlayerColor;
  parsedChapters: ParsedChapterDraft[];
  preDueLineIndices?: number[];
}): {
  course: Course;
  chapters: Chapter[];
  lines: TrainableLine[];
} {
  const courseId = generateId('course');
  const chapters: Chapter[] = [];
  const lines: TrainableLine[] = [];
  const chapterIds: string[] = [];

  let globalLineIdx = 0;
  const now = Date.now();

  for (const chDraft of params.parsedChapters) {
    const chapterId = generateId('chap');
    const lineIds: string[] = [];

    for (const lineDraft of chDraft.lines) {
      const lineId = generateId('line');
      const srs = createInitialSRS();

      // Optionally mark sample lines as due now so user can immediately test Review mode
      if (params.preDueLineIndices?.includes(globalLineIdx)) {
        srs.status = 'learning';
        srs.level = 0;
        srs.intervalHours = 4;
        srs.nextReviewAt = now - 15 * 60 * 1000; // Due 15 minutes ago
        srs.lastReviewedAt = now - 4.25 * HOUR_MS;
      }

      const srsByColor = {
        white: params.color === 'white' ? srs : createInitialSRS(),
        black: params.color === 'black' ? srs : createInitialSRS(),
      };

      const line: TrainableLine = {
        id: lineId,
        chapterId,
        courseId,
        title: chDraft.title,
        branchLabel: lineDraft.branchLabel,
        isMainLine: lineDraft.isMainLine,
        startFen: lineDraft.startFen,
        introComment: lineDraft.introComment,
        moves: lineDraft.moves,
        srs,
        srsByColor,
      };
      lines.push(line);
      lineIds.push(lineId);
      globalLineIdx++;
    }

    const subVariations = chDraft.subVariations.map((sub) => ({
      id: generateId('sub'),
      chapterId,
      courseId,
      branchLabel: sub.branchLabel,
      startFen: sub.startFen,
      introComment: sub.introComment,
      moves: sub.moves,
      deviationPly: sub.deviationPly,
    }));

    chapters.push({
      id: chapterId,
      courseId,
      index: chDraft.index,
      title: chDraft.title,
      headers: chDraft.headers,
      startFen: chDraft.startFen,
      introComment: chDraft.introComment,
      lineIds,
      subVariations,
      moveTree: chDraft.moveTree,
    });
    chapterIds.push(chapterId);
  }

  const course: Course = {
    id: courseId,
    title: params.title.trim() || 'Repertorio sin título',
    description: params.description.trim(),
    color: params.color,
    createdAt: Date.now(),
    chapterIds,
  };

  return { course, chapters, lines };
}

export function createEmptyDatabase(): AppDatabase {
  return {
    courses: {},
    chapters: {},
    lines: {},
    history: [],
    settings: { ...DEFAULT_SETTINGS },
    seeded: true,
  };
}

export function createSeededDatabase(): AppDatabase {
  const db: AppDatabase = {
    courses: {},
    chapters: {},
    lines: {},
    history: [],
    settings: { ...DEFAULT_SETTINGS },
    seeded: true,
  };

  for (const sample of SAMPLE_COURSES) {
    const parsed = parsePgnText(sample.pgn);
    const { course, chapters, lines } = buildCourseEntities({
      title: sample.title,
      description: sample.description,
      color: sample.color,
      parsedChapters: parsed.chapters,
      preDueLineIndices: sample.preDueLineIndices,
    });
    db.courses[course.id] = course;
    for (const ch of chapters) db.chapters[ch.id] = ch;
    for (const l of lines) db.lines[l.id] = l;
  }

  return db;
}

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open error'));
  });
}

export async function loadDatabase(): Promise<AppDatabase> {
  // Try IndexedDB first
  try {
    const idb = await openIndexedDB();
    const loaded = await new Promise<AppDatabase | undefined>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve(req.result as AppDatabase | undefined);
      req.onerror = () => reject(req.error);
    });
    idb.close();

    if (loaded && loaded.seeded) {
      return {
        ...loaded,
        settings: { ...DEFAULT_SETTINGS, ...(loaded.settings ?? {}) },
      };
    }
  } catch {
    // Fallback to localStorage below
  }

  // Fallback: localStorage
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabase;
      if (parsed && parsed.seeded) {
        return {
          ...parsed,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }

  // First launch: seed example courses and persist
  const seeded = createSeededDatabase();
  await saveDatabase(seeded);
  return seeded;
}

export async function clearLocalDatabase(): Promise<void> {
  try {
    const idb = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore
  }

  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // ignore
  }
}

export async function saveDatabase(db: AppDatabase): Promise<void> {
  let savedToIdb = false;
  try {
    const idb = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(db, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
    savedToIdb = true;
  } catch {
    // fallback below
  }

  // Keep a lightweight mirror or fallback in localStorage if small enough
  try {
    const json = JSON.stringify(db);
    if (!savedToIdb || json.length < 2_500_000) {
      localStorage.setItem(LS_FALLBACK_KEY, json);
    }
  } catch {
    // Quota exceeded on localStorage is fine when IndexedDB succeeded
  }
}
