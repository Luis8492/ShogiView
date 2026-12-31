import { BOARD_SIZE, demoteKind, emptyBoard, emptyHands, isPromotedKind, promoteKind } from './board';
import type { Board, Hands, Move, PieceKind, Position, Side, Square } from './types';

const SFEN_PIECE_KIND: Record<string, PieceKind> = {
  p: '歩', l: '香', n: '桂', s: '銀', g: '金', b: '角', r: '飛', k: '玉',
};
const KIND_TO_SFEN = new Map<PieceKind, string>([
  ...Object.entries(SFEN_PIECE_KIND).map(([letter, kind]): [PieceKind, string] => [kind, letter]),
  ['王', 'k'],
]);
const SFEN_HAND_ORDER = ['r', 'b', 'g', 's', 'n', 'l', 'p'];

function parseSfenBoard(boardToken: string): Board {
  const board = emptyBoard();
  const ranks = boardToken.split('/');
  if (ranks.length !== BOARD_SIZE) throw new Error('Invalid SFEN board ranks.');

  ranks.forEach((rankToken, rankIdx) => {
    let fileIdx = 0;
    let promoted = false;
    for (const ch of rankToken) {
      if (ch === '+') {
        promoted = true;
        continue;
      }
      if (/\d/.test(ch)) {
        fileIdx += parseInt(ch, 10);
        promoted = false;
        continue;
      }
      const base = SFEN_PIECE_KIND[ch.toLowerCase()];
      if (!base) throw new Error(`Invalid SFEN piece: ${ch}`);
      if (fileIdx >= BOARD_SIZE) throw new Error('Invalid SFEN board width.');
      const side: Side = ch === ch.toUpperCase() ? 'B' : 'W';
      const kind = promoted ? promoteKind(base) : base;
      board[rankIdx][BOARD_SIZE - 1 - fileIdx] = { side, kind };
      fileIdx += 1;
      promoted = false;
    }
    if (fileIdx !== BOARD_SIZE) throw new Error('Invalid SFEN board width.');
  });

  return board;
}

function parseSfenHands(handToken: string): Hands {
  const hands = emptyHands();
  if (handToken === '-') return hands;
  const re = /(\d+)?([A-Za-z])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(handToken)) !== null) {
    const count = m[1] ? parseInt(m[1], 10) : 1;
    const pieceChar = m[2];
    const base = SFEN_PIECE_KIND[pieceChar.toLowerCase()];
    if (!base) continue;
    const side: Side = pieceChar === pieceChar.toUpperCase() ? 'B' : 'W';
    for (let i = 0; i < count; i++) hands[side].push(base);
  }
  return hands;
}

/** Parses "<board> <turn> <hands> [move number]", with an optional "position" / "sfen" prefix. */
export function parseSfen(text: string): Position {
  const tokens = text.trim().replace(/^position\s+/, '').replace(/^sfen\s+/, '').split(/\s+/);
  if (tokens.length < 3) throw new Error('SFEN requires board / turn / hand tokens.');
  return {
    board: parseSfenBoard(tokens[0]),
    turn: tokens[1] === 'w' ? 'W' : 'B',
    hands: parseSfenHands(tokens[2]),
  };
}

/** Formats a position as SFEN without the trailing move number. */
export function toSfen({ board, hands, turn }: Position): string {
  const letterFor = (kind: PieceKind, side: Side) => {
    const letter = KIND_TO_SFEN.get(demoteKind(kind)) ?? '';
    return (isPromotedKind(kind) ? '+' : '') + (side === 'B' ? letter.toUpperCase() : letter);
  };
  const rows = board.map((row) => {
    let text = '';
    let empties = 0;
    for (let f = BOARD_SIZE - 1; f >= 0; f--) {
      const piece = row[f];
      if (!piece) {
        empties += 1;
        continue;
      }
      if (empties) text += empties;
      empties = 0;
      text += letterFor(piece.kind, piece.side);
    }
    return text + (empties || '');
  });
  let handText = '';
  for (const side of ['B', 'W'] as Side[]) {
    for (const letter of SFEN_HAND_ORDER) {
      const count = hands[side].filter((kind) => KIND_TO_SFEN.get(kind) === letter).length;
      if (count) handText += (count > 1 ? count : '') + (side === 'B' ? letter.toUpperCase() : letter);
    }
  }
  return `${rows.join('/')} ${turn === 'B' ? 'b' : 'w'} ${handText || '-'}`;
}

/** Formats a move the way USI engines read it, such as `7g7f`, `8h2b+` or `P*5e`. */
export function toUsiMove({ to, from, kind, promoted, drop }: Move): string {
  const square = ({ f, r }: { f: number; r: number }) => `${f}${'abcdefghi'[r - 1]}`;
  if (drop || !from) return `${KIND_TO_SFEN.get(demoteKind(kind ?? '歩'))?.toUpperCase() ?? ''}*${square(to)}`;
  return `${square(from)}${square(to)}${promoted ? '+' : ''}`;
}

/** Reads a move in USI notation. The position is the one before the move. Returns null for anything else, such as `resign`. */
export function parseUsiMove(
  usi: string,
  { board }: Position,
): { to: Square; from?: Square; kind: PieceKind; promoted: boolean; drop: boolean } | null {
  const match = usi.match(/^(?:([1-9])([a-i])|([PLNSGBR])\*)([1-9])([a-i])(\+?)$/);
  if (!match) return null;
  const [, fromFile, fromRank, letter, toFile, toRank, promotion] = match;
  const square = (file: string, rank: string) => ({ f: Number(file), r: 'abcdefghi'.indexOf(rank) + 1 });
  const from = fromFile ? square(fromFile, fromRank) : undefined;
  const kind = from ? board[from.r - 1][from.f - 1]?.kind : SFEN_PIECE_KIND[letter.toLowerCase()];
  if (!kind) return null;
  return { to: square(toFile, toRank), from, kind, promoted: promotion === '+', drop: !from };
}
