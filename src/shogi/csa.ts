import { BOARD_SIZE, demoteKind, emptyBoard, emptyHands } from './board';
import type { PieceKind, Position, Side } from './types';

const CSA_PIECE_KIND: Record<string, PieceKind> = {
  FU: '歩', KY: '香', KE: '桂', GI: '銀', KI: '金', KA: '角', HI: '飛', OU: '玉',
  TO: 'と', NY: '成香', NK: '成桂', NG: '成銀', UM: '馬', RY: '龍',
};

/** Parses a CSA board position. The turn is undefined when the text does not state it. */
export function parseCsaPosition(text: string): Omit<Position, 'turn'> & { turn?: Side } {
  const board = emptyBoard();
  const hands = emptyHands();
  let turn: Side | undefined;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    if (/^P[1-9]/.test(line)) {
      const rank = parseInt(line[1], 10);
      const row = line.slice(2);
      for (let i = 0; i < BOARD_SIZE; i++) {
        const token = row.slice(i * 3, i * 3 + 3);
        if (token.length < 3 || token === ' * ') continue;
        const kind = CSA_PIECE_KIND[token.slice(1)];
        if (!kind) continue;
        board[rank - 1][BOARD_SIZE - 1 - i] = { side: token[0] === '+' ? 'B' : 'W', kind };
      }
      continue;
    }
    if (/^P[+-]/.test(line)) {
      const side: Side = line[1] === '+' ? 'B' : 'W';
      for (const entry of line.slice(2).match(/\d{2}[A-Z]{2}/g) ?? []) {
        const kind = CSA_PIECE_KIND[entry.slice(2)];
        if (!kind) continue;
        const f = parseInt(entry[0], 10);
        const r = parseInt(entry[1], 10);
        if (f === 0 && r === 0) {
          hands[side].push(demoteKind(kind));
        } else if (f >= 1 && r >= 1) {
          board[r - 1][f - 1] = { side, kind };
        }
      }
      continue;
    }
    if (line === '+' || line === '-') turn = line === '+' ? 'B' : 'W';
  }
  return { board, hands, turn };
}
