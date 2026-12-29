import type { PlayedMove } from '../shogi/replay';
import type { PieceKind, Position } from '../shogi/types';

export interface PlayerInfo {
  name?: string;
  time?: string;
}

/** Draws the board together with the pieces in hand and the players. */
export interface BoardView {
  /** `isNextMove` tells that the position shown until now was the one just before `lastMove`. */
  show(position: Position, lastMove: PlayedMove | null, isNextMove: boolean): void;
}

const HAND_PIECE_ORDER: PieceKind[] = ['飛', '角', '金', '銀', '桂', '香', '歩', '玉', '王'];

/** Counts the pieces in hand, in the order to show them. */
export function countHand(pieces: PieceKind[]): { kind: PieceKind; count: number }[] {
  const kinds = new Set([...HAND_PIECE_ORDER, ...pieces]);
  return Array.from(kinds, (kind) => ({ kind, count: pieces.filter((piece) => piece === kind).length }))
    .filter(({ count }) => count > 0);
}
