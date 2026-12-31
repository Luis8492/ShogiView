import type { Evaluation } from '../evaluation/evaluation';

export type Side = 'B' | 'W'; // B=先手(下手), W=後手(上手)

export type PieceKind = '歩'|'香'|'桂'|'銀'|'金'|'角'|'飛'|'玉'|'王'|'と'|'成香'|'成桂'|'成銀'|'馬'|'龍';

export interface Piece { side: Side; kind: PieceKind; }

export interface Square { f: number; r: number } // file(筋)1-9, rank(段)1-9

export type Board = (Piece | null)[][]; // [rank-1][file-1]

export type Hands = Record<Side, PieceKind[]>;

export type SourceFormat = 'kif' | 'sfen' | 'bod' | 'csa';

export interface Move {
  n: number;             // 手数
  to: Square;            // 行き先
  from?: Square;         // 元位置 例: (27)
  kind?: PieceKind;      // 記載の駒
  rawKind?: string;      // 表示用の駒表記（例: 歩成）
  promoted?: boolean;    // 成った指し手か
  promotionDeclined?: boolean; // 不成の指し手か
  drop?: boolean;        // 持ち駒からの打ち
  timestamp?: string;    // ( 0:12/00:00:12) など
  rawTo?: string;        // 元の移動先表示 (例: "同")
}

/** A position in a record, with what comment lines (starting with `*`) say about it. */
export interface Commented {
  /** The comment without the lines that hold evaluations. */
  comment?: string;
  /** Lines of the source text that hold the comment, 0-based. */
  commentLines: number[];
  evaluation?: Evaluation;
  /** Lines of the source text that hold evaluations, 0-based. */
  evaluationLines: number[];
}

/** The comment of the root line describes the starting position. Variations have none: it belongs to their first move. */
export interface VariationLine extends Commented {
  startMoveNumber: number;
  moves: ParsedMove[];
  parent?: { line: VariationLine; anchorMoveCount: number };
  leadVariations: VariationLine[];
  isExpanded: boolean;
  /** Line of the source text that starts this variation, 0-based. 0 for the root line. */
  sourceLine: number;
}

export interface ParsedMove extends Move, Commented {
  /** Line of the source text that holds the move, 0-based. */
  sourceLine: number;
  variations: VariationLine[];
  areVariationsExpanded: boolean;
}

export interface ParsedSource {
  header: Record<string, string>;
  root: VariationLine;
  initialBoard: Board;
  initialHands: Hands;
  initialTurn: Side;
}

export interface Position {
  board: Board;
  hands: Hands;
  turn: Side;
}

/**
 * Points at a position in a game. `lineIndex` follows the order of `enumerateLines`;
 * `moveIndex` is the last move played on that line, or -1 for the start of the line.
 */
export interface MoveRef {
  lineIndex: number;
  moveIndex: number;
}
