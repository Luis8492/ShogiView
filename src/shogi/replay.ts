import { cloneBoard, cloneHands, demoteKind, oppositeSide, promoteKind } from './board';
import type {
  Move, MoveRef, ParsedMove, ParsedSource, Piece, PieceKind, Position, Side, Square, VariationLine,
} from './types';

/** Side that plays the given move number, taking handicap games and custom start positions into account. */
export function sideOfMove(moveNumber: number, initialTurn: Side): Side {
  return moveNumber % 2 === 1 ? initialTurn : oppositeSide(initialTurn);
}

export function startPosition(source: ParsedSource): Position {
  return {
    board: cloneBoard(source.initialBoard),
    hands: cloneHands(source.initialHands),
    turn: source.initialTurn,
  };
}

export function clonePosition(position: Position): Position {
  return { board: cloneBoard(position.board), hands: cloneHands(position.hands), turn: position.turn };
}

/** Plays a move on the position in place. Returns false, leaving the position as is, if it cannot be played. */
export function applyMove(position: Position, move: Move, initialTurn: Side): boolean {
  const { board, hands } = position;
  const side = sideOfMove(move.n, initialTurn);
  const { to, from } = move;

  if (move.drop) {
    const kind = demoteKind(move.kind ?? '歩');
    const idxInHand = hands[side].indexOf(kind);
    if (idxInHand >= 0) hands[side].splice(idxInHand, 1);
    board[to.r - 1][to.f - 1] = { side, kind };
    position.turn = oppositeSide(side);
    return true;
  }

  const moving = from ? board[from.r - 1]?.[from.f - 1] : null;
  if (!from || !moving) return false;
  const target = board[to.r - 1][to.f - 1];
  if (target && target.side !== side) hands[side].push(demoteKind(target.kind));
  board[from.r - 1][from.f - 1] = null;
  const kind = move.kind ?? (move.promoted ? promoteKind(moving.kind) : moving.kind);
  board[to.r - 1][to.f - 1] = { side: moving.side, kind };
  position.turn = oppositeSide(side);
  return true;
}

/** Moves from the start of the game up to the first `count` moves of the line, through its parent lines. */
export function gatherMoves(line: VariationLine, count: number): ParsedMove[] {
  const own = line.moves.slice(0, Math.max(0, count));
  if (!line.parent) return own;
  return gatherMoves(line.parent.line, line.parent.anchorMoveCount).concat(own);
}

/** A move with what it did to the board. */
export interface PlayedMove {
  move: ParsedMove;
  /** The move played before this one. */
  previous: ParsedMove | null;
  to: Square;
  /** Missing for drops. */
  from?: Square;
  /** What the piece was before the move, which differs from the piece on the board after a promotion. */
  kindBefore?: PieceKind;
  captured: Piece | null;
}

/** Plays the line up to its first `count` moves. `lastMove` is null if no move was played. */
export function playLine(
  source: ParsedSource,
  line: VariationLine,
  count: number,
): { position: Position; lastMove: PlayedMove | null } {
  const position = startPosition(source);
  let lastMove: PlayedMove | null = null;
  let previous: ParsedMove | null = null;
  for (const move of gatherMoves(line, count)) {
    const { to } = move;
    const from = move.drop ? undefined : move.from;
    const kindBefore = from && position.board[from.r - 1]?.[from.f - 1]?.kind;
    const captured = position.board[to.r - 1][to.f - 1];
    if (!applyMove(position, move, source.initialTurn)) continue;
    lastMove = { move, previous, to, from, kindBefore, captured };
    previous = move;
  }
  return { position, lastMove };
}

/** Lists the root line and every variation, in an order that is stable for the same source text. */
export function enumerateLines(root: VariationLine): VariationLine[] {
  const lines: VariationLine[] = [];
  const visit = (line: VariationLine) => {
    lines.push(line);
    line.leadVariations.forEach(visit);
    for (const move of line.moves) move.variations.forEach(visit);
  };
  visit(root);
  return lines;
}

/** Points at the position after the move, or at the starting position if there is no move. */
export function locateMove(root: VariationLine, move?: ParsedMove): MoveRef {
  if (move) {
    const lines = enumerateLines(root);
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const moveIndex = lines[lineIndex].moves.indexOf(move);
      if (moveIndex >= 0) return { lineIndex, moveIndex };
    }
  }
  return { lineIndex: 0, moveIndex: -1 };
}

export interface VisitedPosition extends MoveRef {
  /** Reused between visits, so copy what you keep. */
  position: Position;
  /** Sequential number of this position within the game. */
  id: number;
  /** Id of the position one move earlier, or -1 for the starting position. */
  parentId: number;
  /** Move number as written in the record; 0 for the starting position. */
  moveNumber: number;
}

/**
 * Visits every position in the game: the starting position (moveIndex -1 on the root line)
 * and the position after each move of each line.
 */
export function walkPositions(source: ParsedSource, visitor: (visited: VisitedPosition) => void): void {
  const lineIndexes = new Map(enumerateLines(source.root).map((line, idx) => [line, idx] as const));
  let nextId = 0;

  const walkLine = (line: VariationLine, position: Position, startId: number) => {
    const lineIndex = lineIndexes.get(line) ?? 0;
    let parentId = startId;
    for (const lead of line.leadVariations) walkLine(lead, clonePosition(position), parentId);
    line.moves.forEach((move, moveIndex) => {
      applyMove(position, move, source.initialTurn);
      const id = nextId++;
      visitor({ position, id, parentId, lineIndex, moveIndex, moveNumber: move.n });
      parentId = id;
      for (const variation of move.variations) walkLine(variation, clonePosition(position), id);
    });
  };

  const position = startPosition(source);
  const startId = nextId++;
  visitor({ position, id: startId, parentId: -1, lineIndex: 0, moveIndex: -1, moveNumber: 0 });
  walkLine(source.root, position, startId);
}
