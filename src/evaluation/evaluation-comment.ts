import { demoteKind, promoteKind } from '../shogi/board';
import { JAPANESE_KIND_MAP, JP_NUM_FULL, JP_NUM_KANJI, PIECE_NAME_PATTERN, parseSquare } from '../shogi/notation';
import type { Side, Square } from '../shogi/types';
import { UNKNOWN_MATE_SCORE, mateScore } from './evaluation';
import type { BestMove, Evaluation } from './evaluation';

// Evaluations are stored in comments the way ShogiGUI does it. A line in the record looks like this:
//   **解析 0 ○ 候補1 時間 00:08.8 深さ 25/29 ノード数 48676400 評価値 253 読み筋 △５四歩(53) ▲３五歩(36) …
// The functions here work on the text after the first asterisk.

/** Lines that ShogiGUI adds: the engines, the analysis, and other moves it considered. */
const SHOGI_GUI_RE = /^\*(?:Engines \d+ |(解析|検討|対局|候補手)(?: \d+)?[ ].*評価値 )/;
/** Lines that ShogiBoard adds. The whole line has to match, because people also write about evaluations themselves. */
const SHOGI_BOARD_RE = /^評価値 ([+−-]?\d+|(先手|後手)(?:(\d+)手詰|勝ち))(?: 【(?:疑問手|悪手|大悪手)】)?(?: 読み筋 (.*))?$/;

/** Kinds of lines that evaluate the position they belong to, the most reliable first. */
const SOURCES = ['解析', '検討', '対局'];

const SQUARE_PATTERN = `[${JP_NUM_FULL}1-9][${JP_NUM_KANJI}1-9]`;
const FIRST_MOVE_RE = new RegExp(
  `^[▲△▼▽☗☖]?(同[ \\u3000]*|${SQUARE_PATTERN})(${PIECE_NAME_PATTERN})[右左直上引寄]*(不成|成)?(打)?(?:\\((\\d)(\\d)\\))?`,
);

/** Reads the first move of a line of play. `previousTo` is where the last move before it went. */
function parseFirstMove(text: string, previousTo?: Square): BestMove | undefined {
  const match = text.trim().match(FIRST_MOVE_RE);
  if (!match) return undefined;
  const [, square, piece, promotion, drop, file, rank] = match;
  const to = square.startsWith('同') ? previousTo : parseSquare(square);
  if (!to) return undefined;
  return {
    to: { ...to },
    from: file ? { f: Number(file), r: Number(rank) } : undefined,
    kind: JAPANESE_KIND_MAP[piece],
    promoted: promotion === '成',
    drop: drop !== undefined,
  };
}

function parseScore(text: string): Pick<Evaluation, 'score' | 'mate'> | null {
  const mate = text.match(/^([+-])?詰(?: *(\d+))?/);
  if (mate) {
    const sign = mate[1] === '-' ? -1 : 1;
    return mate[2] ? { score: mateScore(sign, Number(mate[2])), mate: Number(mate[2]) } : { score: sign * UNKNOWN_MATE_SCORE };
  }
  const score = text.match(/^[+-]?\d+/);
  return score && { score: Number(score[0]) };
}

interface Candidate {
  evaluation: Evaluation;
  source: number;
  depth: number;
}

function parseShogiGuiLine(text: string, previousTo?: Square): Candidate | null {
  const source = SOURCES.indexOf(text.match(SHOGI_GUI_RE)?.[1] ?? '');
  if (source < 0) return null; // 候補手 is about the position before the move.
  const field = (name: string) => text.match(new RegExp(`${name} (\\S+)`))?.[1];
  const [, scoreText, line] = text.match(/評価値 (.*?)(?: 読み筋 (.*))?$/) ?? [];
  const score = parseScore(scoreText ?? '');
  if (!score) return null;
  const depth = field('深さ');
  const nodes = field('ノード数');
  const time = field('時間')?.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  const evaluation: Evaluation = {
    ...score,
    best: parseFirstMove(line ?? '', previousTo),
    depth,
    nodes: nodes ? Number(nodes) : undefined,
    milliseconds: time ? Math.round((Number(time[1]) * 60 + Number(time[2])) * 1000) : undefined,
  };
  return { evaluation, source, depth: parseInt(depth ?? '0', 10) || 0 };
}

function parseShogiBoardLine(text: string, previousTo?: Square): Evaluation | null {
  const match = text.match(SHOGI_BOARD_RE);
  if (!match) return null;
  const [, scoreText, winner, mateText, line] = match;
  const best = parseFirstMove(line ?? '', previousTo);
  if (winner) {
    const mate = Number(mateText ?? 0);
    return { score: mateScore(winner === '先手' ? 1 : -1, mate), mate, best };
  }
  return { score: Number(scoreText.replace('−', '-')), best };
}

export function isEvaluationLine(text: string): boolean {
  return SHOGI_GUI_RE.test(text) || SHOGI_BOARD_RE.test(text);
}

/**
 * Picks the evaluation of a position from the lines it has. When ShogiGUI runs out of time while it compares
 * several moves, 候補1 can still have the result of the round before, so the deepest line counts.
 */
export function readEvaluation(lines: string[], previousTo?: Square): Evaluation | undefined {
  let chosen: Candidate | null = null;
  for (const text of lines) {
    const board = parseShogiBoardLine(text, previousTo);
    const found = board ? { evaluation: board, source: SOURCES.length, depth: 0 } : parseShogiGuiLine(text, previousTo);
    if (!found) continue;
    if (!chosen || found.source < chosen.source || (found.source === chosen.source && found.depth > chosen.depth)) chosen = found;
  }
  return chosen?.evaluation;
}

function isInPromotionZone({ r }: Square, side: Side): boolean {
  return side === 'B' ? r <= 3 : r >= 7;
}

function formatBestMove({ to, from, kind, promoted, drop }: BestMove, side: Side, previousTo?: Square): string {
  const isRecapture = previousTo !== undefined && previousTo.f === to.f && previousTo.r === to.r;
  const square = isRecapture ? '同\u3000' : `${JP_NUM_FULL[to.f - 1]}${JP_NUM_KANJI[to.r - 1]}`;
  const canPromote = promoteKind(kind) !== kind && [to, from].some((place) => place && !drop && isInPromotionZone(place, side));
  const promotion = promoted ? '成' : canPromote ? '不成' : '';
  const origin = drop ? '打' : from ? `(${from.f}${from.r})` : '';
  return `${side === 'B' ? '▲' : '△'}${square}${kind}${promotion}${origin}`;
}

function formatTime(milliseconds: number): string {
  const tenths = Math.round(milliseconds / 100);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(tenths / 600))}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}

export interface EvaluationContext {
  /** The side to move in the evaluated position. */
  turn: Side;
  /** Where the move that led to the position went. */
  previousTo?: Square;
  /** Whether that move was the best one. */
  isPreviousBest: boolean;
}

/** Writes an evaluation on one line. Of the line of play, only the best move is kept. */
export function formatEvaluation(evaluation: Evaluation, { turn, previousTo, isPreviousBest }: EvaluationContext): string {
  const { score, mate, best, depth, nodes, milliseconds } = evaluation;
  const parts = [`*解析 0 ${isPreviousBest ? '○' : ''}`];
  if (milliseconds !== undefined) parts.push(`時間 ${formatTime(milliseconds)}`);
  if (depth) parts.push(`深さ ${depth}`);
  if (nodes !== undefined) parts.push(`ノード数 ${nodes}`);
  parts.push(`評価値 ${mate === undefined ? score : `${score > 0 ? '+' : '-'}詰 ${mate}`}`);
  if (best) parts.push(`読み筋 ${formatBestMove(best, turn, previousTo)}`);
  return parts.join(' ');
}

/** Whether a move in the record is the best move. The origin is compared only if both are known. */
export function isSameMove(
  best: BestMove,
  move: { to: Square; from?: Square; kind?: BestMove['kind']; promoted?: boolean; drop?: boolean },
): boolean {
  if (best.to.f !== move.to.f || best.to.r !== move.to.r) return false;
  if (best.promoted !== (move.promoted ?? false) || best.drop !== (move.drop ?? false)) return false;
  if (best.from && move.from) return best.from.f === move.from.f && best.from.r === move.from.r;
  const before = move.promoted && move.kind ? demoteKind(move.kind) : move.kind;
  return before === best.kind || (isKing(before) && isKing(best.kind));
}

function isKing(kind?: string): boolean {
  return kind === '玉' || kind === '王';
}
