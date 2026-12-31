import type { PieceKind, Square } from '../shogi/types';

/** The move the engine would play in a position. */
export interface BestMove {
  to: Square;
  /** Missing for drops, and when the text it was read from does not tell. */
  from?: Square;
  /** The piece before the move. */
  kind: PieceKind;
  promoted: boolean;
  drop: boolean;
}

/** How good a position is. Scores are always from the point of view of sente. */
export interface Evaluation {
  /** Centipawns. A mate counts as ±(MATE_SCORE - moves to mate). */
  score: number;
  /** Moves to mate, if there is one. The sign of the score tells who wins. */
  mate?: number;
  best?: BestMove;
  /** Like "19/25", as in `depth` and `seldepth`. */
  depth?: string;
  nodes?: number;
  milliseconds?: number;
}

/** What the vertical axis shows: the winning rate of sente, or the score. */
export type EvalUnit = 'rate' | 'score';

export const MATE_SCORE = 30000;
/** Stands for a mate of unknown length. */
export const UNKNOWN_MATE_SCORE = MATE_SCORE - 1000;
/** Where the axis for scores ends. */
export const SCORE_LIMIT = 2000;

/** Turns a score into the winning rate of sente. 600 is the usual constant in computer shogi. */
export function winRate(score: number): number {
  return 1 / (1 + Math.exp(-score / 600));
}

/** Place on the vertical axis: 0 when gote wins, 1 when sente wins. */
export function evalPosition(score: number, unit: EvalUnit): number {
  if (unit === 'rate') return winRate(score);
  return Math.min(1, Math.max(0, (score + SCORE_LIMIT) / (2 * SCORE_LIMIT)));
}

export function mateScore(sign: 1 | -1, moves: number): number {
  return sign * (MATE_SCORE - moves);
}

export function formatScore({ score, mate }: Evaluation): string {
  if (mate !== undefined) {
    const winner = score > 0 ? 'Sente' : 'Gote';
    return mate === 0 ? `${winner} wins` : `${winner} mates in ${mate}`;
  }
  if (Math.abs(score) === UNKNOWN_MATE_SCORE) return score > 0 ? 'Sente mates' : 'Gote mates';
  if (score === 0) return '0';
  return score > 0 ? `+${score}` : `−${-score}`;
}

export type Judgement = 'best' | 'inaccuracy' | 'mistake' | 'blunder';

/**
 * Judges a move by how much it lowers the winning rate of the player, not by the difference in score.
 * That way, going from +3000 to +2000 is not a mistake.
 */
export function judgeMove(before: Evaluation, after: Evaluation, isBest: boolean, moverSign: 1 | -1): Judgement | null {
  if (isBest) return 'best';
  const loss = winRate(before.score * moverSign) - winRate(after.score * moverSign);
  if (loss >= 0.3) return 'blunder';
  if (loss >= 0.15) return 'mistake';
  return loss >= 0.075 ? 'inaccuracy' : null;
}
