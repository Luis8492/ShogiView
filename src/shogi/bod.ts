import { BOARD_SIZE, emptyBoard, emptyHands } from './board';
import { JAPANESE_KIND_MAP, PIECE_NAME_PATTERN, parseCount } from './notation';
import type { Board, Hands, PieceKind, Side } from './types';

const HAND_LINE_RE = /^(先手|下手|後手|上手)の持駒[：:](.*)$/;
const TURN_LINE_RE = /^(先手|下手|後手|上手)番$/;
const HAND_PIECE_RE = /([飛角金銀桂香歩])([一二三四五六七八九十]+|[0-9０-９]+)?/g;

function sideOf(name: string): Side {
  return name === '先手' || name === '下手' ? 'B' : 'W';
}

function parseHandPieces(content: string): PieceKind[] {
  const pieces: PieceKind[] = [];
  for (const [, kind, count] of Array.from(content.matchAll(HAND_PIECE_RE))) {
    for (let i = 0; i < parseCount(count); i++) pieces.push(JAPANESE_KIND_MAP[kind]);
  }
  return pieces;
}

function parseRowTokens(rowContent: string): string[] | null {
  const normalized = rowContent.replace(/[ \u3000]/g, '');
  const tokens = normalized.match(new RegExp(`v?${PIECE_NAME_PATTERN}|・`, 'g'));
  if (!tokens || tokens.length !== BOARD_SIZE || tokens.join('') !== normalized) return null;
  return tokens;
}

export interface BodDiagram {
  board: Board;
  hands: Hands;
  /** Undefined when the text does not say whose turn it is. */
  turn?: Side;
  /** Number of board rows found; 0 means the text contains no diagram. */
  rowCount: number;
}

/** Reads a board diagram. Lines that are not part of a diagram are ignored, so KIF text can be passed as is. */
export function parseBodDiagram(text: string): BodDiagram {
  const diagram: BodDiagram = { board: emptyBoard(), hands: emptyHands(), rowCount: 0 };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const handMatch = line.match(HAND_LINE_RE);
    if (handMatch) {
      diagram.hands[sideOf(handMatch[1])] = parseHandPieces(handMatch[2]);
      continue;
    }
    const turnMatch = line.match(TURN_LINE_RE);
    if (turnMatch) {
      diagram.turn = sideOf(turnMatch[1]);
      continue;
    }
    const rowMatch = line.match(/^\|([^|]+)\|/);
    if (!rowMatch || diagram.rowCount >= BOARD_SIZE) continue;
    const tokens = parseRowTokens(rowMatch[1]);
    tokens?.forEach((token, idx) => {
      if (token === '・') return;
      diagram.board[diagram.rowCount][BOARD_SIZE - 1 - idx] = {
        side: token.startsWith('v') ? 'W' : 'B',
        kind: JAPANESE_KIND_MAP[token.replace(/^v/, '')],
      };
    });
    // Count unreadable rows too, so that the rows below keep their rank.
    diagram.rowCount += 1;
  }
  return diagram;
}
