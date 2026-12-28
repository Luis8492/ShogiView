import { oppositeSide } from '../shogi/board';
import type { Side } from '../shogi/types';
import {
  HAND_KINDS, SQUARE_COUNT, TURN_OFFSET, encodeTurn, flipCode, flipSquare, handOffset,
} from './encoding';

export type HandMode = 'ignore' | 'at-least' | 'exact';

/** Pieces in hand for each side, counted in the order of HAND_KINDS. */
export type HandCounts = Record<Side, number[]>;

export interface PositionQuery {
  /** Piece code required on each square, or null when the square can hold anything. */
  squares: (number | null)[];
  handMode: HandMode;
  hands: HandCounts;
  turn: Side | null;
  /** Also match positions where the two sides are swapped. */
  includeSwapped: boolean;
}

export type Matcher = (data: Uint8Array, base: number) => boolean;

/** True when the query says nothing about the pieces, so that every position would match. */
export function isEmptyQuery(query: PositionQuery): boolean {
  const hasSquare = query.squares.some((code) => code !== null);
  const hasHand = query.handMode !== 'ignore' && [...query.hands.B, ...query.hands.W].some((count) => count > 0);
  return !hasSquare && !hasHand;
}

export function swapSides(query: PositionQuery): PositionQuery {
  return {
    ...query,
    squares: query.squares.map((_, square) => {
      const code = query.squares[flipSquare(square)];
      return code === null ? null : flipCode(code);
    }),
    hands: { B: query.hands.W, W: query.hands.B },
    turn: query.turn && oppositeSide(query.turn),
  };
}

export function compileQuery(query: PositionQuery): Matcher {
  const equals: [number, number][] = [];
  const atLeast: [number, number][] = [];

  for (let square = 0; square < SQUARE_COUNT; square++) {
    const code = query.squares[square];
    if (code !== null) equals.push([square, code]);
  }
  if (query.turn) equals.push([TURN_OFFSET, encodeTurn(query.turn)]);
  if (query.handMode !== 'ignore') {
    const target = query.handMode === 'exact' ? equals : atLeast;
    for (const side of ['B', 'W'] as Side[]) {
      HAND_KINDS.forEach((_, kindIndex) => target.push([handOffset(side, kindIndex), query.hands[side][kindIndex]]));
    }
  }

  return (data, base) => {
    for (const [offset, value] of equals) if (data[base + offset] !== value) return false;
    for (const [offset, value] of atLeast) if (data[base + offset] < value) return false;
    return true;
  };
}
