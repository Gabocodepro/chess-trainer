export type PlayerColor = 'white' | 'black';

export interface BoardArrow {
  startSquare: string;
  endSquare: string;
  color: string;
}

export interface SquareHighlight {
  square: string;
  color: string;
}

export interface ParsedMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  color: 'w' | 'b';
  moveNumber: number;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  comment: string;
  nags: string[];
  arrows: BoardArrow[];
  highlights: SquareHighlight[];
}

export type LineStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface SRSState {
  status: LineStatus;
  level: number;
  intervalHours: number;
  easeFactor: number;
  nextReviewAt: number | null;
  lastReviewedAt: number | null;
  streak: number;
  lapses: number;
  totalReviews: number;
  correctMoves: number;
  totalMoveAttempts: number;
}

export interface TrainableLine {
  id: string;
  chapterId: string;
  courseId: string;
  title: string;
  branchLabel: string;
  isMainLine: boolean;
  startFen: string;
  introComment: string;
  moves: ParsedMove[];
  srs: SRSState;
  /** Independent SRS progress per side so any line can be trained as White OR Black */
  srsByColor?: Record<PlayerColor, SRSState>;
}

export interface PgnTreeNode {
  id: string;
  move: ParsedMove | null;
  fen: string;
  introComment?: string;
  children: PgnTreeNode[];
}

export interface SubVariation {
  id: string;
  chapterId: string;
  courseId: string;
  branchLabel: string;
  startFen: string;
  introComment: string;
  moves: ParsedMove[];
  deviationPly: number;
}

export interface Chapter {
  id: string;
  courseId: string;
  index: number;
  title: string;
  headers: Record<string, string>;
  startFen: string;
  introComment: string;
  lineIds: string[];
  /** Short variations (< 3 moves per side different from main line): ChessBase viewer only, no SRS */
  subVariations?: SubVariation[];
  /** Full hierarchical PGN tree for the ChessBase-style interactive viewer */
  moveTree?: PgnTreeNode;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  color: PlayerColor;
  createdAt: number;
  chapterIds: string[];
}

export interface ReviewHistoryEntry {
  id: string;
  lineId: string;
  courseId: string;
  color?: PlayerColor;
  timestamp: number;
  mode: 'learn' | 'review';
  mistakes: number;
  usedReveal: boolean;
  movesPlayed: number;
  passed: boolean;
}

export type BoardTheme = 'slate' | 'green' | 'wood' | 'blue';

export interface AppSettings {
  muted: boolean;
  autoReplyDelayMs: number;
  boardTheme: BoardTheme;
  showCoordinates: boolean;
  /** User-chosen board width in pixels (340..820) shared across Learn, Review & PGN Viewer */
  boardSizePx: number;
}

export interface AppDatabase {
  courses: Record<string, Course>;
  chapters: Record<string, Chapter>;
  lines: Record<string, TrainableLine>;
  history: ReviewHistoryEntry[];
  settings: AppSettings;
  seeded: boolean;
}

export type TrainerMode = 'learn' | 'review';

export interface TrainingSessionConfig {
  mode: TrainerMode;
  lineIds: string[];
  title: string;
  sourceCourseId?: string;
  /** Optional explicit side override ('white' | 'black'); defaults to each line's course color */
  trainAsColor?: PlayerColor;
}
