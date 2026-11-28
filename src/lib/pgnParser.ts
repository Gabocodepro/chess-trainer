import { Chess } from 'chess.js';
import type { BoardArrow, ParsedMove, PgnTreeNode, SquareHighlight } from '../types/chess';

export interface ParsedLineDraft {
  branchLabel: string;
  isMainLine: boolean;
  startFen: string;
  introComment: string;
  moves: ParsedMove[];
}

export interface ParsedSubVariationDraft {
  branchLabel: string;
  startFen: string;
  introComment: string;
  moves: ParsedMove[];
  deviationPly: number;
}

export interface ParsedChapterDraft {
  index: number;
  title: string;
  headers: Record<string, string>;
  startFen: string;
  introComment: string;
  lines: ParsedLineDraft[];
  subVariations: ParsedSubVariationDraft[];
  moveTree: PgnTreeNode;
  warnings: string[];
}

export interface PgnParseResult {
  chapters: ParsedChapterDraft[];
  totalLines: number;
  totalSubVariations: number;
  warnings: string[];
}

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const NAG_SYMBOLS: Record<number, string> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
  7: '□',
  10: '=',
  11: '=',
  13: '∞',
  14: '⩲',
  15: '⩱',
  16: '±',
  17: '∓',
  18: '+-',
  19: '-+',
  22: '⨀',
  32: '⟳',
  36: '→',
  40: '↑',
  132: '⇄',
  140: '△',
  142: '⌓',
  146: 'N',
};

export const NAG_DESCRIPTIONS: Record<string, string> = {
  '!': 'Buena jugada',
  '?': 'Error',
  '!!': 'Jugada brillante',
  '??': 'Error grave',
  '!?': 'Jugada interesante',
  '?!': 'Jugada dudosa',
  '□': 'Única jugada',
  '=': 'Igualdad',
  '∞': 'Posición poco clara',
  '⩲': 'Ligera ventaja blanca',
  '⩱': 'Ligera ventaja negra',
  '±': 'Ventaja blanca',
  '∓': 'Ventaja negra',
  '+-': 'Ventaja decisiva blanca',
  '-+': 'Ventaja decisiva negra',
  '→': 'Con iniciativa',
  '↑': 'Con ataque',
  '⇄': 'Contrajuego',
  '△': 'Con la idea de',
  N: 'Novedad teórica',
};

const ANNOTATION_COLOR_MAP: Record<string, string> = {
  G: 'rgba(16, 185, 129, 0.82)', // Green / Emerald
  R: 'rgba(244, 63, 94, 0.82)', // Red / Rose
  Y: 'rgba(245, 158, 11, 0.85)', // Yellow / Amber
  B: 'rgba(56, 189, 248, 0.82)', // Blue / Sky
};

const HIGHLIGHT_COLOR_MAP: Record<string, string> = {
  G: 'rgba(16, 185, 129, 0.35)',
  R: 'rgba(244, 63, 94, 0.38)',
  Y: 'rgba(245, 158, 11, 0.38)',
  B: 'rgba(56, 189, 248, 0.35)',
};

function parseCommentMetadata(rawComment: string): {
  text: string;
  arrows: BoardArrow[];
  highlights: SquareHighlight[];
} {
  const arrows: BoardArrow[] = [];
  const highlights: SquareHighlight[] = [];

  // Extract [%cal Ge2e4,Rd7d5]
  const calRegex = /\[%cal\s+([^\]]+)\]/gi;
  let match: RegExpExecArray | null;
  while ((match = calRegex.exec(rawComment)) !== null) {
    const items = match[1].split(',');
    for (const item of items) {
      const trimmed = item.trim();
      const arrowMatch = /^([GRYB])([a-h][1-8])([a-h][1-8])$/i.exec(trimmed);
      if (arrowMatch) {
        const colorKey = arrowMatch[1].toUpperCase();
        arrows.push({
          startSquare: arrowMatch[2].toLowerCase(),
          endSquare: arrowMatch[3].toLowerCase(),
          color: ANNOTATION_COLOR_MAP[colorKey] ?? ANNOTATION_COLOR_MAP.G,
        });
      }
    }
  }

  // Extract [%csl Ge4,Rf7]
  const cslRegex = /\[%csl\s+([^\]]+)\]/gi;
  while ((match = cslRegex.exec(rawComment)) !== null) {
    const items = match[1].split(',');
    for (const item of items) {
      const trimmed = item.trim();
      const sqMatch = /^([GRYB])([a-h][1-8])$/i.exec(trimmed);
      if (sqMatch) {
        const colorKey = sqMatch[1].toUpperCase();
        highlights.push({
          square: sqMatch[2].toLowerCase(),
          color: HIGHLIGHT_COLOR_MAP[colorKey] ?? HIGHLIGHT_COLOR_MAP.G,
        });
      }
    }
  }

  // Strip all [%...] command blocks (clk, eval, emt, cal, csl, mdl, etc.)
  const cleanedText = rawComment
    .replace(/\[%[a-zA-Z0-9_]+\s+[^\]]*\]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text: cleanedText, arrows, highlights };
}

type TokenType =
  | 'COMMENT'
  | 'RAV_START'
  | 'RAV_END'
  | 'NAG'
  | 'RESULT'
  | 'MOVE_NUMBER'
  | 'SYMBOL';

interface Token {
  type: TokenType;
  value: string;
}

function tokenizeMovetext(movetext: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = movetext.length;

  while (i < len) {
    const ch = movetext[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Brace comment { ... }
    if (ch === '{') {
      i++;
      const start = i;
      let depth = 1;
      while (i < len && depth > 0) {
        if (movetext[i] === '{') depth++;
        else if (movetext[i] === '}') depth--;
        if (depth > 0) i++;
      }
      const comment = movetext.slice(start, i);
      if (i < len && movetext[i] === '}') i++;
      tokens.push({ type: 'COMMENT', value: comment });
      continue;
    }

    // Semicolon line comment ; ...
    if (ch === ';') {
      i++;
      const start = i;
      while (i < len && movetext[i] !== '\n') i++;
      tokens.push({ type: 'COMMENT', value: movetext.slice(start, i).trim() });
      continue;
    }

    // RAV start/end
    if (ch === '(') {
      tokens.push({ type: 'RAV_START', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RAV_END', value: ')' });
      i++;
      continue;
    }

    // Numeric NAG $123
    if (ch === '$') {
      i++;
      const start = i;
      while (i < len && /\d/.test(movetext[i])) i++;
      tokens.push({ type: 'NAG', value: movetext.slice(start, i) });
      continue;
    }

    // Escape line %... (PGN spec)
    if (ch === '%' && (i === 0 || movetext[i - 1] === '\n')) {
      while (i < len && movetext[i] !== '\n') i++;
      continue;
    }

    // Standalone dots/ellipses
    if (ch === '.') {
      while (i < len && movetext[i] === '.') i++;
      continue;
    }

    // Word/symbol token
    const start = i;
    while (i < len && !/[\s{}();$]/.test(movetext[i])) {
      i++;
    }
    const raw = movetext.slice(start, i);
    if (!raw) continue;

    // Result tokens
    if (raw === '1-0' || raw === '0-1' || raw === '1/2-1/2' || raw === '*' || raw === '½-½') {
      tokens.push({ type: 'RESULT', value: raw });
      continue;
    }

    // Pure move numbers like 1. or 12...
    if (/^\d+\.+$/.test(raw)) {
      tokens.push({ type: 'MOVE_NUMBER', value: raw });
      continue;
    }

    // Move number glued to SAN without space (e.g., "1.e4", "12...Nf6")
    const gluedMatch = /^(\d+\.+)(.+)$/.exec(raw);
    if (gluedMatch) {
      tokens.push({ type: 'MOVE_NUMBER', value: gluedMatch[1] });
      const rest = gluedMatch[2];
      if (rest === '1-0' || rest === '0-1' || rest === '1/2-1/2' || rest === '*') {
        tokens.push({ type: 'RESULT', value: rest });
      } else {
        tokens.push({ type: 'SYMBOL', value: rest });
      }
      continue;
    }

    // Standalone NAG glyphs (if separated by space)
    if (/^[!?]+$/.test(raw)) {
      tokens.push({ type: 'NAG', value: raw });
      continue;
    }

    tokens.push({ type: 'SYMBOL', value: raw });
  }

  return tokens;
}

interface RawGameBlock {
  headers: Record<string, string>;
  movetext: string;
}

/**
 * Splits a PGN file containing one or multiple games into header + movetext blocks.
 * Handles empty headers, missing result tokens, CRLF, BOM, and multiline comments containing brackets.
 */
function splitPgnIntoGames(input: string): RawGameBlock[] {
  const cleaned = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
  const games: RawGameBlock[] = [];

  let currentHeaders: Record<string, string> = {};
  let currentMovetextLines: string[] = [];
  let hasHeaders = false;
  let hasMovetext = false;
  let braceDepth = 0;
  let ravDepth = 0;

  const headerRegex = /^\s*\[\s*([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\s*\]\s*$/;

  const flushGame = () => {
    const movetext = currentMovetextLines.join('\n').trim();
    if (hasHeaders || movetext.length > 0) {
      games.push({ headers: currentHeaders, movetext });
    }
    currentHeaders = {};
    currentMovetextLines = [];
    hasHeaders = false;
    hasMovetext = false;
    braceDepth = 0;
    ravDepth = 0;
  };

  for (const line of lines) {
    const trimmed = line.trim();

    // Never split a game while inside a {comment} or inside a (variation) tree
    if (braceDepth === 0 && ravDepth === 0) {
      const hMatch = headerRegex.exec(line);
      if (hMatch) {
        // If we already collected movetext, this header starts a brand new chapter/game
        if (hasMovetext) {
          flushGame();
        }
        const key = hMatch[1];
        const value = hMatch[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
        currentHeaders[key] = value;
        hasHeaders = true;
        continue;
      }
    }

    if (trimmed.length === 0) {
      if (hasMovetext) {
        currentMovetextLines.push('');
      }
      continue;
    }

    // Update brace comment & RAV parenthesis nesting state
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (braceDepth === 0) {
        if (ch === ';') break; // semicolon comments extend to end of line
        if (ch === '(') ravDepth++;
        else if (ch === ')') ravDepth = Math.max(0, ravDepth - 1);
      }
    }

    currentMovetextLines.push(line);
    hasMovetext = true;
  }

  flushGame();
  return games;
}

interface MoveTreeNode {
  id: string;
  move: ParsedMove | null; // null only for root node
  fen: string;
  introComment: string; // only meaningful on root
  children: MoveTreeNode[]; // children[0] is main continuation, children[1..] are variations
}

function extractInlineNags(rawSan: string): { san: string; nags: string[] } {
  let san = rawSan.trim();
  const nags: string[] = [];

  // Handle inline glyphs at the end like e4!?, Nf3!!, Qxh7#!, O-O?!
  const suffixMatch = /^(.*?)([!?]{1,2})$/.exec(san);
  if (suffixMatch && suffixMatch[1].length > 0) {
    san = suffixMatch[1];
    nags.push(suffixMatch[2]);
  }

  // Normalize zero castling 0-0 / 0-0-0 -> O-O / O-O-O
  if (/^0-0-0([+#]?)$/.test(san)) {
    san = san.replace(/^0-0-0/, 'O-O-O');
  } else if (/^0-0([+#]?)$/.test(san)) {
    san = san.replace(/^0-0/, 'O-O');
  }

  // Strip trailing e.p. if present
  san = san.replace(/e\.p\.$/i, '').trim();

  return { san, nags };
}

function tryExecuteMove(chess: Chess, sanCandidate: string) {
  try {
    return chess.move(sanCandidate);
  } catch {
    // Try stripping check/mate symbols in case export had inaccurate +/#
    const stripped = sanCandidate.replace(/[+#]+$/, '');
    if (stripped !== sanCandidate) {
      try {
        return chess.move(stripped);
      } catch {
        // continue
      }
    }
    // Try permissive (non-strict) SAN
    try {
      return chess.move(stripped, { strict: false });
    } catch {
      return null;
    }
  }
}

function parseNagToken(value: string): string | null {
  if (/^\d+$/.test(value)) {
    const num = Number(value);
    return NAG_SYMBOLS[num] ?? null;
  }
  if (/^[!?]{1,2}$/.test(value)) {
    return value;
  }
  return null;
}

function getMoveNumberFromFen(fen: string): number {
  const parts = fen.split(' ');
  const n = Number(parts[5]);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function deriveChapterTitle(
  headers: Record<string, string>,
  index: number,
  fallbackTitle?: string
): string {
  const isUseful = (val?: string) => {
    if (!val) return false;
    const t = val.trim();
    return t.length > 0 && t !== '?' && t !== '??' && t !== '-' && t.toLowerCase() !== 'unknown';
  };

  if (isUseful(headers.ChapterName)) return headers.ChapterName;
  if (isUseful(headers.Chapter)) return headers.Chapter;

  const event = headers.Event;
  const white = headers.White;
  const black = headers.Black;
  const opening = headers.Opening;
  const variation = headers.Variation;

  // Lichess Study format often sets Event as "Study Name: Chapter Name"
  if (isUseful(event)) {
    const colonIdx = event.indexOf(':');
    if (colonIdx !== -1 && event.slice(colonIdx + 1).trim().length > 0) {
      return event.slice(colonIdx + 1).trim();
    }
    // If Event is generic ("Casual Game", "Rated Blitz game", etc.) prefer Opening or Players
    const genericEvents = ['casual game', 'lichess study', 'new game', 'game'];
    if (!genericEvents.includes(event.toLowerCase())) {
      if (isUseful(opening) && !event.toLowerCase().includes(opening.toLowerCase())) {
        return `${event} — ${opening}`;
      }
      return event;
    }
  }

  if (isUseful(opening)) {
    return isUseful(variation) ? `${opening}: ${variation}` : opening;
  }

  if (isUseful(white) && isUseful(black)) {
    return `${white} vs ${black}`;
  }
  if (isUseful(white)) return white;
  if (isUseful(black)) return black;

  if (fallbackTitle && fallbackTitle.trim().length > 0) {
    return fallbackTitle.trim();
  }

  return `Capítulo ${index + 1}`;
}

function parseSingleGame(
  block: RawGameBlock,
  index: number,
  fallbackTitle?: string,
  minVariationPlies = 6
): ParsedChapterDraft {
  const warnings: string[] = [];
  const startFen =
    block.headers.FEN && block.headers.FEN.trim().length > 0
      ? block.headers.FEN.trim()
      : STANDARD_START_FEN;

  // Validate start FEN
  let validStartFen = startFen;
  try {
    const check = new Chess(startFen);
    validStartFen = check.fen();
  } catch {
    warnings.push(`Capítulo ${index + 1}: FEN inicial inválido, usando posición estándar.`);
    validStartFen = STANDARD_START_FEN;
  }

  let nodeCounter = 0;
  const root: MoveTreeNode = {
    id: `n_${nodeCounter++}`,
    move: null,
    fen: validStartFen,
    introComment: '',
    children: [],
  };

  const tokens = tokenizeMovetext(block.movetext);
  let pos = 0;

  function parseSequence(parentNode: MoveTreeNode): void {
    let currentParent = parentNode;
    let lastCreatedNode: MoveTreeNode | null = null;
    let lastParentBeforeMove: MoveTreeNode = parentNode;

    while (pos < tokens.length) {
      const token = tokens[pos];

      if (token.type === 'RAV_END') {
        pos++;
        return;
      }

      if (token.type === 'RESULT' || token.type === 'MOVE_NUMBER') {
        pos++;
        continue;
      }

      if (token.type === 'COMMENT') {
        const parsed = parseCommentMetadata(token.value);
        if (lastCreatedNode && lastCreatedNode.move) {
          if (parsed.text) {
            lastCreatedNode.move.comment = lastCreatedNode.move.comment
              ? `${lastCreatedNode.move.comment}\n\n${parsed.text}`
              : parsed.text;
          }
          if (parsed.arrows.length > 0) {
            lastCreatedNode.move.arrows.push(...parsed.arrows);
          }
          if (parsed.highlights.length > 0) {
            lastCreatedNode.move.highlights.push(...parsed.highlights);
          }
        } else if (!currentParent.move) {
          // Intro comment before first move
          if (parsed.text) {
            currentParent.introComment = currentParent.introComment
              ? `${currentParent.introComment}\n\n${parsed.text}`
              : parsed.text;
          }
        }
        pos++;
        continue;
      }

      if (token.type === 'NAG') {
        const sym = parseNagToken(token.value);
        if (sym && lastCreatedNode && lastCreatedNode.move) {
          if (!lastCreatedNode.move.nags.includes(sym)) {
            lastCreatedNode.move.nags.push(sym);
          }
        }
        pos++;
        continue;
      }

      if (token.type === 'RAV_START') {
        pos++;
        // A variation is an alternative to lastCreatedNode, so it branches off lastParentBeforeMove
        const branchAnchor = lastCreatedNode ? lastParentBeforeMove : currentParent;
        parseSequence(branchAnchor);
        continue;
      }

      if (token.type === 'SYMBOL') {
        const { san, nags } = extractInlineNags(token.value);
        pos++;

        if (!san || san === '--' || san === 'Z0') {
          // Null move in ChessBase PGNs — skip gracefully
          continue;
        }

        const chess = new Chess(currentParent.fen);
        const fenBefore = chess.fen();
        const moveNumber = getMoveNumberFromFen(fenBefore);
        const executed = tryExecuteMove(chess, san);

        if (!executed) {
          warnings.push(
            `Capítulo ${index + 1}: no se pudo interpretar la jugada "${token.value}" (jugada ${moveNumber}).`
          );
          continue;
        }

        const fenAfter = chess.fen();
        const parsedMove: ParsedMove = {
          san: executed.san,
          uci: `${executed.from}${executed.to}${executed.promotion ?? ''}`,
          from: executed.from,
          to: executed.to,
          promotion: executed.promotion,
          fenBefore,
          fenAfter,
          color: executed.color,
          moveNumber,
          isCapture: executed.isCapture() || executed.isEnPassant(),
          isCheck: chess.isCheck(),
          isCheckmate: chess.isCheckmate(),
          comment: '',
          nags: [...nags],
          arrows: [],
          highlights: [],
        };

        const newNode: MoveTreeNode = {
          id: `n_${nodeCounter++}`,
          move: parsedMove,
          fen: fenAfter,
          introComment: '',
          children: [],
        };

        currentParent.children.push(newNode);
        lastParentBeforeMove = currentParent;
        lastCreatedNode = newNode;
        currentParent = newNode;
      }
    }
  }

  parseSequence(root);

  // Extract main line moves first (always following children[0])
  const mainLineMoves: ParsedMove[] = [];
  let cursor: MoveTreeNode | undefined = root;
  while (cursor && cursor.children.length > 0) {
    const firstChild: MoveTreeNode = cursor.children[0];
    if (firstChild.move) {
      mainLineMoves.push(firstChild.move);
    }
    cursor = firstChild;
  }

  // Classify every leaf branch relative to the chapter's Main Line:
  // - Main line -> trainable SRS line (`isMainLine: true`)
  // - Branch with >= `minVariationPlies` (default 6 = 3 full moves per side) differing from Main Line -> trainable SRS Variant (`lines`)
  // - Branch with < `minVariationPlies` differing from Main Line -> non-SRS Sub-variation (`subVariations`) for ChessBase PGN viewer
  const lines: ParsedLineDraft[] = [];
  const subVariations: ParsedSubVariationDraft[] = [];
  const seenLineSignatures = new Set<string>();
  const seenSubSignatures = new Set<string>();

  function formatMoveLabel(m: ParsedMove): string {
    return m.color === 'w' ? `${m.moveNumber}.${m.san}` : `${m.moveNumber}...${m.san}`;
  }

  function countCommonPrefixWithMain(pathMoves: ParsedMove[]): number {
    let common = 0;
    const maxLen = Math.min(pathMoves.length, mainLineMoves.length);
    while (common < maxLen && pathMoves[common].uci === mainLineMoves[common].uci) {
      common++;
    }
    return common;
  }

  function dfs(
    node: MoveTreeNode,
    pathMoves: ParsedMove[],
    deviations: string[],
    isMainBranch: boolean
  ) {
    if (node.children.length === 0) {
      if (pathMoves.length > 0) {
        const signature = pathMoves.map((m) => m.uci).join(' ');

        if (isMainBranch) {
          if (!seenLineSignatures.has(signature)) {
            seenLineSignatures.add(signature);
            lines.push({
              branchLabel: 'Línea principal',
              isMainLine: true,
              startFen: validStartFen,
              introComment: root.introComment,
              moves: pathMoves,
            });
          }
          return;
        }

        const commonPrefix = countCommonPrefixWithMain(pathMoves);
        const differentPliesFromMain = pathMoves.length - commonPrefix;
        const branchLabel = `Variante ${deviations.join(' / ')}`;

        if (differentPliesFromMain >= minVariationPlies) {
          if (!seenLineSignatures.has(signature)) {
            seenLineSignatures.add(signature);
            lines.push({
              branchLabel,
              isMainLine: false,
              startFen: validStartFen,
              introComment: root.introComment,
              moves: pathMoves,
            });
          }
        } else {
          if (!seenSubSignatures.has(signature) && !seenLineSignatures.has(signature)) {
            seenSubSignatures.add(signature);
            subVariations.push({
              branchLabel: `Subvariante ${deviations.join(' / ')}`,
              startFen: validStartFen,
              introComment: root.introComment,
              moves: pathMoves,
              deviationPly: commonPrefix,
            });
          }
        }
      }
      return;
    }

    node.children.forEach((child, childIdx) => {
      if (!child.move) return;
      const isChildMain = isMainBranch && childIdx === 0;
      const nextDeviations =
        childIdx === 0 ? deviations : [...deviations, formatMoveLabel(child.move)];
      dfs(child, [...pathMoves, child.move], nextDeviations, isChildMain);
    });
  }

  dfs(root, [], [], true);

  const title = deriveChapterTitle(block.headers, index, fallbackTitle);

  return {
    index,
    title,
    headers: block.headers,
    startFen: validStartFen,
    introComment: root.introComment,
    lines,
    subVariations,
    moveTree: root,
    warnings,
  };
}

export interface PgnParseOptions {
  /** Fallback title used when a single-game PGN has no descriptive [Event] or [ChapterName] */
  fallbackTitle?: string;
  /** Minimum full moves per side differing from the main line to become a trainable SRS variant (default: 3 = 6 plies) */
  minVariationMovesPerSide?: number;
}

export function parsePgnText(pgnText: string, options?: PgnParseOptions): PgnParseResult {
  const blocks = splitPgnIntoGames(pgnText);
  const chapters: ParsedChapterDraft[] = [];
  const warnings: string[] = [];
  const minMovesPerSide = options?.minVariationMovesPerSide ?? 3;
  const minVariationPlies = Math.max(0, Math.round(minMovesPerSide * 2));

  blocks.forEach((block, idx) => {
    const chapterFallback = blocks.length === 1 ? options?.fallbackTitle : undefined;
    const chapter = parseSingleGame(block, idx, chapterFallback, minVariationPlies);
    warnings.push(...chapter.warnings);
    if (chapter.lines.length > 0) {
      chapters.push(chapter);
    } else {
      warnings.push(
        `Se omitió el bloque "${chapter.title}" porque no contenía jugadas válidas.`
      );
    }
  });

  const totalLines = chapters.reduce((acc, ch) => acc + ch.lines.length, 0);
  const totalSubVariations = chapters.reduce((acc, ch) => acc + ch.subVariations.length, 0);
  return { chapters, totalLines, totalSubVariations, warnings };
}
