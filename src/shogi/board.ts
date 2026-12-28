import type { Board, Hands, Piece, PieceKind, Side } from './types';

export const BOARD_SIZE = 9;

export function emptyBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
}

export function emptyHands(): Hands {
  return { B: [], W: [] };
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}

export function cloneHands(hands: Hands): Hands {
  return { B: [...hands.B], W: [...hands.W] };
}

export function oppositeSide(side: Side): Side {
  return side === 'B' ? 'W' : 'B';
}

export function initialBoard(): Board {
  // 9x9 [rank(1..9)][file(1..9)] as [r-1][f-1]
  // 段はKIF表記と同じ順序で、段1が後手側最上段、段9が先手側最下段
  const board = emptyBoard();
  const put = (f: number, r: number, kind: PieceKind, side: Side) => { board[r - 1][f - 1] = { kind, side }; };
  const backRank: PieceKind[] = ['香', '桂', '銀', '金', '玉', '金', '銀', '桂', '香'];

  backRank.forEach((kind, idx) => {
    put(idx + 1, 1, kind === '玉' ? '王' : kind, 'W');
    put(idx + 1, 9, kind, 'B');
  });
  for (let f = 1; f <= BOARD_SIZE; f++) {
    put(f, 3, '歩', 'W');
    put(f, 7, '歩', 'B');
  }
  put(8, 2, '飛', 'W'); put(2, 2, '角', 'W');
  put(2, 8, '飛', 'B'); put(8, 8, '角', 'B');
  return board;
}

// 上手(W)が落とす駒の位置 [筋, 段]
const ROOK_AND_BISHOP: [number, number][] = [[8, 2], [2, 2]];
const BOTH_LANCES: [number, number][] = [[1, 1], [9, 1]];
const BOTH_KNIGHTS: [number, number][] = [[2, 1], [8, 1]];
const BOTH_SILVERS: [number, number][] = [[3, 1], [7, 1]];
const BOTH_GOLDS: [number, number][] = [[4, 1], [6, 1]];
const FOUR_PIECES = [...ROOK_AND_BISHOP, ...BOTH_LANCES];
const SIX_PIECES = [...FOUR_PIECES, ...BOTH_KNIGHTS];
const EIGHT_PIECES = [...SIX_PIECES, ...BOTH_SILVERS];

const HANDICAPS: Record<string, [number, number][]> = {
  香落ち: [[1, 1]],
  右香落ち: [[9, 1]],
  角落ち: [[2, 2]],
  飛車落ち: [[8, 2]],
  飛落ち: [[8, 2]],
  飛香落ち: [[8, 2], [1, 1]],
  二枚落ち: ROOK_AND_BISHOP,
  三枚落ち: [...ROOK_AND_BISHOP, [1, 1]],
  四枚落ち: FOUR_PIECES,
  五枚落ち: [...FOUR_PIECES, [8, 1]],
  左五枚落ち: [...FOUR_PIECES, [2, 1]],
  六枚落ち: SIX_PIECES,
  左七枚落ち: [...SIX_PIECES, [3, 1]],
  右七枚落ち: [...SIX_PIECES, [7, 1]],
  八枚落ち: EIGHT_PIECES,
  十枚落ち: [...EIGHT_PIECES, ...BOTH_GOLDS],
};

/** Returns the starting board for a 手合割 header, or null when it is an even game or unknown. */
export function handicapBoard(name: string | undefined): Board | null {
  const removed = name ? HANDICAPS[name.trim()] : undefined;
  if (!removed) return null;
  const board = initialBoard();
  for (const [f, r] of removed) board[r - 1][f - 1] = null;
  return board;
}

const PROMOTIONS: [PieceKind, PieceKind][] = [
  ['歩', 'と'], ['香', '成香'], ['桂', '成桂'], ['銀', '成銀'], ['角', '馬'], ['飛', '龍'],
];
const PROMOTED = new Map<PieceKind, PieceKind>(PROMOTIONS);
const DEMOTED = new Map<PieceKind, PieceKind>(PROMOTIONS.map(([base, promoted]) => [promoted, base]));

export function promoteKind(kind: PieceKind): PieceKind {
  return PROMOTED.get(kind) ?? kind;
}

export function demoteKind(kind: PieceKind): PieceKind {
  return DEMOTED.get(kind) ?? kind;
}

export function isPromotedKind(kind: PieceKind): boolean {
  return DEMOTED.has(kind);
}
