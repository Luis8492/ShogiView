import type { ShogiBlock } from '../search/sources';
import { parseKif } from '../shogi/kif';
import { enumerateLines } from '../shogi/replay';
import type { MoveRef, VariationLine } from '../shogi/types';

/** Replaces the lines from `from` up to but not including `to`. */
export interface LineEdit {
  from: number;
  to: number;
  lines: string[];
}

/** Removes what is lost when a comment is written to a record and read back. */
export function normalizeComment(comment: string): string {
  return comment.split(/\r?\n/).map((line) => line.trim()).join('\n').replace(/^\n+|\n+$/g, '');
}

/** Line where a comment on the starting position goes: right before the first move. */
export function startCommentLine(root: VariationLine, lineCount: number): number {
  const starts = [...root.moves.slice(0, 1), ...root.leadVariations.slice(0, 1)].map(({ sourceLine }) => sourceLine);
  return Math.min(lineCount, ...starts);
}

/** Works out how to change the note so that a position in the block has the given comment. */
export function editComment(markdown: string, block: ShogiBlock, ref: MoveRef, comment: string): LineEdit | null {
  const { root } = parseKif(block.text);
  const move = enumerateLines(root)[ref.lineIndex]?.moves[ref.moveIndex];
  if (!move && ref.moveIndex >= 0) return null;

  const blockLines = block.text.split('\n');
  const { commentLines: oldLines } = move ?? root;
  const text = normalizeComment(comment);
  // Keep the style of records that put a space after the asterisk.
  const marker = oldLines.length && /^\s*\*\s+\S/.test(blockLines[oldLines[0]]) ? '* ' : '*';
  const newLines = text ? text.split('\n').map((line) => block.indent + (marker + line).trimEnd()) : [];

  const from = oldLines.length ? oldLines[0] : move ? move.sourceLine + 1 : startCommentLine(root, blockLines.length);
  const to = oldLines.length ? oldLines[oldLines.length - 1] + 1 : from;
  const offset = block.line + 1;
  // The comment can be spread out, so keep the other lines in between.
  const kept = markdown.split(/\r?\n/).slice(offset + from, offset + to).filter((_, idx) => !oldLines.includes(from + idx));
  return { from: offset + from, to: offset + to, lines: [...newLines, ...kept] };
}

export function applyLineEdit(text: string, { from, to, lines }: LineEdit): string {
  const lineEnd = text.includes('\r\n') ? '\r' : '';
  const all = text.split('\n');
  all.splice(from, to - from, ...lines.map((line) => line + lineEnd));
  return all.join('\n');
}
