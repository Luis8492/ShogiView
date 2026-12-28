import type { Position, Side } from '../shogi/types';
import {
  EMPTY_CODE, HAND_KINDS, RECORD_SIZE, SQUARE_COUNT, encodePosition, handOffset,
} from './encoding';
import type { HandCounts, HandMode, PositionQuery } from './query';

/** 'toggle' switches a square on or off as a condition; a piece code puts that piece (or an empty square) there. */
export type EditTool = 'toggle' | number;

export interface QueryCell {
  code: number;
  /** Whether matching positions must have exactly this on the square. */
  isCondition: boolean;
}

/** The query being edited: a board whose squares are each either a condition or just shown for reference. */
export class QueryState {
  cells: QueryCell[] = [];
  handMode: HandMode = 'ignore';
  hands: HandCounts = { B: [], W: [] };
  turn: Side | null = null;
  includeSwapped = false;

  constructor() {
    this.clear();
  }

  clear(): void {
    this.cells = Array.from({ length: SQUARE_COUNT }, () => ({ code: EMPTY_CODE, isCondition: false }));
    this.hands = { B: HAND_KINDS.map(() => 0), W: HAND_KINDS.map(() => 0) };
    this.handMode = 'ignore';
    this.turn = null;
  }

  /** Loads a position so that only that exact position matches. */
  loadPosition(position: Position): void {
    const record = new Uint8Array(RECORD_SIZE);
    encodePosition(position, record, 0);
    this.cells = Array.from(record.subarray(0, SQUARE_COUNT), (code) => ({ code, isCondition: true }));
    this.hands = {
      B: HAND_KINDS.map((_, kindIndex) => record[handOffset('B', kindIndex)]),
      W: HAND_KINDS.map((_, kindIndex) => record[handOffset('W', kindIndex)]),
    };
    this.handMode = 'exact';
    this.turn = position.turn;
  }

  selectAll(): void {
    for (const cell of this.cells) cell.isCondition = true;
  }

  /** Drops every condition but keeps the pieces on the board, ready for picking squares. */
  deselectAll(): void {
    for (const cell of this.cells) cell.isCondition = false;
    this.handMode = 'ignore';
    this.turn = null;
  }

  applyTool(square: number, tool: EditTool): void {
    const cell = this.cells[square];
    if (tool === 'toggle') {
      cell.isCondition = !cell.isCondition;
    } else if (cell.isCondition && cell.code === tool) {
      cell.isCondition = false;
    } else {
      cell.code = tool;
      cell.isCondition = true;
    }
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
}
