import { BOARD_SIZE } from '../shogi/board';
import type { Piece, PieceKind, Position, Side } from '../shogi/types';

// A position is stored as a fixed-size run of bytes: 81 squares, 14 hand counts and the side to move.
// Squares are numbered in reading order of the diagram: 0 is ９一, 8 is １一, 80 is １九.
export const SQUARE_COUNT = BOARD_SIZE * BOARD_SIZE;
export const HAND_KINDS: PieceKind[] = ['飛', '角', '金', '銀', '桂', '香', '歩'];
export const HAND_OFFSET = SQUARE_COUNT;
export const TURN_OFFSET = HAND_OFFSET + HAND_KINDS.length * 2;
export const RECORD_SIZE = TURN_OFFSET + 1;

export const EMPTY_CODE = 0;
const GOTE_BIT = 16;
/** Every kind of piece, in the order of the piece codes. */
export const PIECE_KINDS: PieceKind[] = [
  '歩', '香', '桂', '銀', '金', '角', '飛', '玉', 'と', '成香', '成桂', '成銀', '馬', '龍',
];
const KIND_CODES = new Map<PieceKind, number>([
  ...PIECE_KINDS.map((kind, idx): [PieceKind, number] => [kind, idx + 1]),
  ['王', PIECE_KINDS.indexOf('玉') + 1],
]);

export function encodePiece(piece: Piece | null): number {
  if (!piece) return EMPTY_CODE;
  return (KIND_CODES.get(piece.kind) ?? 0) | (piece.side === 'W' ? GOTE_BIT : 0);
}

export function decodePiece(code: number): Piece | null {
  if (code === EMPTY_CODE) return null;
  return { side: code & GOTE_BIT ? 'W' : 'B', kind: PIECE_KINDS[(code & ~GOTE_BIT) - 1] };
}

export function encodeTurn(turn: Side): number {
  return turn === 'B' ? 0 : 1;
}

/** Offset of a hand count within a record. */
export function handOffset(side: Side, kindIndex: number): number {
  return HAND_OFFSET + (side === 'B' ? 0 : HAND_KINDS.length) + kindIndex;
}

export function encodePosition(position: Position, out: Uint8Array, base: number): void {
  for (let square = 0; square < SQUARE_COUNT; square++) {
    const row = Math.floor(square / BOARD_SIZE);
    const file = BOARD_SIZE - 1 - (square % BOARD_SIZE);
    out[base + square] = encodePiece(position.board[row][file]);
  }
  for (const side of ['B', 'W'] as Side[]) {
    for (const kind of position.hands[side]) {
      const kindIndex = HAND_KINDS.indexOf(kind);
      if (kindIndex >= 0) out[base + handOffset(side, kindIndex)] += 1;
    }
  }
  out[base + TURN_OFFSET] = encodeTurn(position.turn);
}

/** The same piece belonging to the other side. */
export function flipCode(code: number): number {
  return code === EMPTY_CODE ? EMPTY_CODE : code ^ GOTE_BIT;
}

/** The square seen from the other side of the board. */
export function flipSquare(square: number): number {
  return SQUARE_COUNT - 1 - square;
}
