import type { PieceKind, Square } from './types';

export const JP_NUM_FULL = '１２３４５６７８９';
export const JP_NUM_KANJI = '一二三四五六七八九';

/** Piece names as they appear in KIF/BOD text, including the one-character forms of promoted pieces. */
export const JAPANESE_KIND_MAP: Record<string, PieceKind> = {
  歩: '歩', 香: '香', 桂: '桂', 銀: '銀', 金: '金', 角: '角', 飛: '飛', 玉: '玉', 王: '王',
  と: 'と', 馬: '馬', 龍: '龍', 竜: '龍', 成香: '成香', 成桂: '成桂', 成銀: '成銀',
  杏: '成香', 圭: '成桂', 全: '成銀',
};

/** Regex alternation of every piece name, two-character names first. */
export const PIECE_NAME_PATTERN = '(?:成香|成桂|成銀|[歩香桂銀金角飛玉王と馬龍竜杏圭全])';

function jpDigitToNum(ch: string): number {
  const fullIdx = JP_NUM_FULL.indexOf(ch);
  if (fullIdx >= 0) return fullIdx + 1;
  const kanjiIdx = JP_NUM_KANJI.indexOf(ch);
  if (kanjiIdx >= 0) return kanjiIdx + 1;
  const n = parseInt(ch, 10);
  if (!isNaN(n) && n >= 1 && n <= 9) return n;
  throw new Error('Invalid digit: ' + ch);
}

export function parseSquare(s: string): Square {
  // 例: "２六" または "26"
  if (s.length < 2) throw new Error('square short');
  return { f: jpDigitToNum(s[0]), r: jpDigitToNum(s[1]) };
}

/** Parses the piece counts used in hands: 歩, 歩二, 歩十八, 歩18, 歩１８. */
export function parseCount(text: string | undefined): number {
  if (!text) return 1;
  const digits = text.replace(/[０-９]/g, (ch) => String('０１２３４５６７８９'.indexOf(ch)));
  if (/^\d+$/.test(digits)) return parseInt(digits, 10);
  const [tens, ones] = text.includes('十') ? text.split('十') : ['', text];
  const tensValue = text.includes('十') ? (tens ? JP_NUM_KANJI.indexOf(tens) + 1 : 1) * 10 : 0;
  return tensValue + (ones ? JP_NUM_KANJI.indexOf(ones) + 1 : 0);
}
