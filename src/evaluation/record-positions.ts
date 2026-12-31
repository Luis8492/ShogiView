import { applyMove, enumerateLines, gatherMoves, sideOfMove, startPosition } from '../shogi/replay';
import { toSfen, toUsiMove } from '../shogi/sfen';
import type { Commented, MoveRef, ParsedMove, ParsedSource, Position, Side, VariationLine } from '../shogi/types';
import { judgeMove } from './evaluation';
import type { Evaluation, Judgement } from './evaluation';
import { isSameMove } from './evaluation-comment';

/** A position in a record, linked to the ones around it. */
export interface RecordPosition {
  /** Unique in the record. Stays the same when only comments change. */
  id: string;
  ref: MoveRef;
  line: VariationLine;
  /** What the text says about the position. */
  target: Commented;
  /** The move that led to the position; null at the start. */
  move: ParsedMove | null;
  parent: RecordPosition | null;
  children: RecordPosition[];
  /** Number of moves from the start. */
  ply: number;
  /** The side to move. */
  turn: Side;
}

/** Evaluations by the id of their position. */
export type Evaluations = ReadonlyMap<string, Evaluation>;

/** Lists the positions of a record: the main line from the start, then the variations. */
export function listPositions({ root, initialTurn }: ParsedSource): RecordPosition[] {
  const start: RecordPosition = {
    id: '0.-1', ref: { lineIndex: 0, moveIndex: -1 }, line: root, target: root, move: null, parent: null, children: [], ply: 0, turn: initialTurn,
  };
  const positions = [start];
  const byMove = new Map<ParsedMove, RecordPosition>();
  enumerateLines(root).forEach((line, lineIndex) => {
    const anchor = line.parent?.line.moves[line.parent.anchorMoveCount - 1];
    let parent = (anchor && byMove.get(anchor)) ?? start;
    line.moves.forEach((move, moveIndex) => {
      const position: RecordPosition = {
        id: `${lineIndex}.${moveIndex}`,
        ref: { lineIndex, moveIndex },
        line,
        target: move,
        move,
        parent,
        children: [],
        ply: parent.ply + 1,
        turn: sideOfMove(move.n + 1, initialTurn),
      };
      parent.children.push(position);
      positions.push(position);
      byMove.set(move, position);
      parent = position;
    });
  });
  return positions;
}

/** Identifies the moves of a record, whatever the comments are. */
export function recordKey(source: ParsedSource): string {
  const lines = enumerateLines(source.root);
  const moves = lines.map(({ parent, moves: own }) => {
    const origin = parent ? `${lines.indexOf(parent.line)}.${parent.anchorMoveCount}` : '';
    return `${origin}:${own.map(toUsiMove).join(' ')}`;
  });
  return [toSfen(startPosition(source)), ...moves].join('\n');
}

/** Finds the board at a position, and the moves to it as a USI engine reads them. Moves that cannot be played are left out. */
export function replayTo(source: ParsedSource, { line, ref }: RecordPosition): { position: Position; moves: string[] } {
  const position = startPosition(source);
  const moves = gatherMoves(line, ref.moveIndex + 1)
    .filter((move) => applyMove(position, move, source.initialTurn))
    .map(toUsiMove);
  return { position, moves };
}

/** What the text says, or else what the engine found out. */
export function evaluationOf(position: RecordPosition, results: Evaluations): Evaluation | undefined {
  return position.target.evaluation ?? results.get(position.id);
}

/** Whether the engine evaluated the position and the text does not say so yet. */
export function isUnsaved({ id, target }: RecordPosition, results: Evaluations): boolean {
  return !target.evaluation && results.has(id);
}

/** Whether the move that led to the position was the best one. Null if that is not known. */
export function isBestMove({ move, parent }: RecordPosition, results: Evaluations): boolean | null {
  const best = parent && evaluationOf(parent, results)?.best;
  return best && move ? isSameMove(best, move) : null;
}

export interface JudgedMove {
  side: Side;
  /** Null for a move that is neither the best nor bad. */
  judgement: Judgement | null;
}

/** Judges the move that led to the position. Returns null if one of the positions before and after it has no evaluation. */
export function judgePosition(position: RecordPosition, results: Evaluations): JudgedMove | null {
  const { parent } = position;
  const before = parent && evaluationOf(parent, results);
  const after = evaluationOf(position, results);
  if (!before || !after) return null;
  const side = parent.turn;
  return { side, judgement: judgeMove(before, after, isBestMove(position, results) ?? false, side === 'B' ? 1 : -1) };
}
