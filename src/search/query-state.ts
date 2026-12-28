import { BOARD_SIZE, demoteKind, oppositeSide, promoteKind } from '../shogi/board';
import type { Piece, PieceKind, Position, Side } from '../shogi/types';
import {
  EMPTY_CODE, HAND_KINDS, RECORD_SIZE, SQUARE_COUNT, decodePiece, encodePiece, encodePosition, handOffset,
} from './encoding';
import type { HandCounts, HandMode, PositionQuery } from './query';

export interface QueryCell {
  code: number;
  /** Whether matching positions must have exactly this on the square. */
  isCondition: boolean;
}

/** Where a piece is taken from. The box holds the pieces that are neither on the board nor in hand. */
export type PieceSpot =
  | { type: 'square'; square: number }
  | { type: 'hand'; side: Side; kind: PieceKind }
  | { type: 'box'; kind: PieceKind };

/** Where a piece is put. */
export type DropZone =
  | { type: 'square'; square: number }
  | { type: 'hand'; side: Side }
  | { type: 'box' };

const PIECES_IN_SET: [PieceKind, number][] = [
  ['玉', 2], ['飛', 2], ['角', 2], ['金', 4], ['銀', 4], ['桂', 4], ['香', 4], ['歩', 18],
];
export const BOX_KINDS = PIECES_IN_SET.map(([kind]) => kind);

/** The query being edited: a board whose squares are each either a condition or just shown for reference. */
export class QueryState {
  cells: QueryCell[] = [];
  hands: HandCounts = { B: [], W: [] };
  handMode: HandMode = 'ignore';
  turn: Side | null = null;
  includeSwapped = false;
  private active: number | null = null;
  /** Which squares were conditions before the current range was selected. */
  private conditionsBeforeRange: boolean[] = [];

  constructor() {
    this.clear();
  }

  /** The square touched last. Ranges start here, and it is the one the piece buttons act on. */
  get activeSquare(): number | null {
    return this.active;
  }

  /** Puts every piece back in the box. */
  clear(): void {
    this.cells = Array.from({ length: SQUARE_COUNT }, () => ({ code: EMPTY_CODE, isCondition: false }));
    this.hands = { B: HAND_KINDS.map(() => 0), W: HAND_KINDS.map(() => 0) };
    this.setActive(null);
  }

  /** Loads a position with every square as a condition. The other options stay as they are. */
  loadPosition(position: Position): void {
    const record = new Uint8Array(RECORD_SIZE);
    encodePosition(position, record, 0);
    this.cells = Array.from(record.subarray(0, SQUARE_COUNT), (code) => ({ code, isCondition: true }));
    this.hands = {
      B: HAND_KINDS.map((_, kindIndex) => record[handOffset('B', kindIndex)]),
      W: HAND_KINDS.map((_, kindIndex) => record[handOffset('W', kindIndex)]),
    };
    this.setActive(null);
  }

  /** Makes every square a condition, or none. The pieces stay where they are. */
  setAllConditions(isCondition: boolean): void {
    for (const cell of this.cells) cell.isCondition = isCondition;
    this.setActive(null);
  }

  toggleCondition(square: number): void {
    const cell = this.cells[square];
    cell.isCondition = !cell.isCondition;
    this.setActive(square);
  }

  /**
   * Gives the rectangle between the active square and this one the state of the active square.
   * Calling it again from the same active square replaces the previous rectangle.
   */
  extendConditions(square: number): void {
    if (this.active === null) {
      this.toggleCondition(square);
      return;
    }
    const { isCondition } = this.cells[this.active];
    const rows = [this.active, square].map((s) => Math.floor(s / BOARD_SIZE)).sort((a, b) => a - b);
    const columns = [this.active, square].map((s) => s % BOARD_SIZE).sort((a, b) => a - b);
    this.cells.forEach((cell, idx) => {
      const row = Math.floor(idx / BOARD_SIZE);
      const column = idx % BOARD_SIZE;
      const isInRange = row >= rows[0] && row <= rows[1] && column >= columns[0] && column <= columns[1];
      cell.isCondition = isInRange ? isCondition : this.conditionsBeforeRange[idx];
    });
  }

  boxCount(kind: PieceKind): number {
    const total = PIECES_IN_SET.find(([name]) => name === kind)?.[1] ?? 0;
    const onBoard = this.cells.filter(({ code }) => {
      const piece = decodePiece(code);
      return piece && demoteKind(piece.kind) === kind;
    }).length;
    return Math.max(0, total - onBoard - this.handCount('B', kind) - this.handCount('W', kind));
  }

  handCount(side: Side, kind: PieceKind): number {
    return this.hands[side][HAND_KINDS.indexOf(kind)] ?? 0;
  }

  /** Sets a hand count, taking the pieces from the box or putting them back. */
  setHandCount(side: Side, kind: PieceKind, count: number): void {
    const max = this.handCount(side, kind) + this.boxCount(kind);
    this.hands[side][HAND_KINDS.indexOf(kind)] = Math.max(0, Math.min(max, Math.floor(count) || 0));
  }

  pieceAt(spot: PieceSpot): Piece | null {
    if (spot.type === 'square') return decodePiece(this.cells[spot.square].code);
    if (spot.type === 'hand') return this.handCount(spot.side, spot.kind) ? { side: spot.side, kind: spot.kind } : null;
    return this.boxCount(spot.kind) ? { side: 'B', kind: spot.kind } : null;
  }

  /** Moves one piece. A piece already on the target square goes back to the box. Returns false if nothing moved. */
  movePiece(from: PieceSpot, to: DropZone): boolean {
    const piece = this.pieceAt(from);
    if (!piece) return false;
    const kind = demoteKind(piece.kind);
    if (from.type === 'square' && to.type === 'square' && from.square === to.square) return false;
    if (from.type === 'hand' && to.type === 'hand' && from.side === to.side) return false;
    if (from.type === 'box' && to.type === 'box') return false;
    if (to.type === 'hand' && !HAND_KINDS.includes(kind)) return false;

    let isCondition = true; // A piece brought onto the board is there to be searched for.
    if (from.type === 'square') {
      const source = this.cells[from.square];
      isCondition = source.isCondition;
      source.code = EMPTY_CODE;
      // The condition moves along with the piece, unless both squares were conditions anyway.
      if (to.type === 'square' && !this.cells[to.square].isCondition) source.isCondition = false;
    } else if (from.type === 'hand') {
      this.hands[from.side][HAND_KINDS.indexOf(kind)] -= 1;
    }

    if (to.type === 'square') {
      const target = this.cells[to.square];
      target.code = encodePiece(piece);
      target.isCondition = target.isCondition || isCondition;
    } else if (to.type === 'hand') {
      this.hands[to.side][HAND_KINDS.indexOf(kind)] += 1;
    }
    this.setActive(to.type === 'square' ? to.square : null);
    return true;
  }

  switchSide(square: number): void {
    this.replacePiece(square, (piece) => ({ ...piece, side: oppositeSide(piece.side) }));
  }

  togglePromotion(square: number): void {
    this.replacePiece(square, ({ side, kind }) => {
      const base = demoteKind(kind);
      return { side, kind: base === kind ? promoteKind(kind) : base };
    });
  }

  /** Steps through sente, promoted sente, gote and promoted gote. */
  turnOver(square: number): void {
    this.replacePiece(square, ({ side, kind }) => {
      const promoted = promoteKind(kind);
      if (promoted !== kind) return { side, kind: promoted };
      return { side: oppositeSide(side), kind: demoteKind(kind) };
    });
  }

  toQuery(): PositionQuery {
    return {
      squares: this.cells.map((cell) => (cell.isCondition ? cell.code : null)),
      handMode: this.handMode,
      hands: this.hands,
      turn: this.turn,
      includeSwapped: this.includeSwapped,
    };
  }

  private replacePiece(square: number, change: (piece: Piece) => Piece): void {
    const piece = decodePiece(this.cells[square].code);
    if (piece) this.cells[square].code = encodePiece(change(piece));
    this.setActive(square);
  }

  private setActive(square: number | null): void {
    this.active = square;
    this.conditionsBeforeRange = this.cells.map((cell) => cell.isCondition);
  }
}
