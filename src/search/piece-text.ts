import { isPromotedKind } from '../shogi/board';
import type { Piece } from '../shogi/types';

const ONE_CHARACTER_NAMES: Record<string, string> = { 王: '玉', 成香: '杏', 成桂: '圭', 成銀: '全' };

/** Writes a piece into an element as one character, upside down for gote. */
export function renderPiece(parent: HTMLElement, piece: Piece): void {
  const el = parent.createSpan({ cls: 'shogi-search-piece', text: ONE_CHARACTER_NAMES[piece.kind] ?? piece.kind });
  if (piece.side === 'W') el.addClass('is-gote');
  if (isPromotedKind(piece.kind)) el.addClass('is-promoted');
}
