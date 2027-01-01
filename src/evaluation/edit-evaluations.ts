import { startCommentLine } from '../comments/edit-comment';
import type { LineEdit } from '../comments/edit-comment';
import type { ShogiBlock } from '../search/sources';
import { commentMarker, parseSource } from '../shogi/parse-source';
import { formatEvaluation } from './evaluation-comment';
import { isBestMove, listPositions } from './record-positions';
import type { Evaluations, RecordPosition } from './record-positions';

/** Changes some lines of a block. Line numbers count from the first line of its text. */
function editBlock(markdown: string, block: ShogiBlock, removed: Set<number>, inserted: Map<number, string>): LineEdit {
  const offset = block.line + 1;
  const lines = markdown.split(/\r?\n/).slice(offset);
  const from = Math.min(...removed, ...inserted.keys());
  const to = Math.max(...Array.from(removed, (idx) => idx + 1), ...inserted.keys());
  if (!Number.isFinite(from)) return { from: offset, to: offset, lines: [] };
  const changed: string[] = [];
  for (let idx = from; idx <= to; idx++) {
    const added = inserted.get(idx);
    if (added !== undefined) changed.push(added);
    if (idx < to && !removed.has(idx)) changed.push(lines[idx]);
  }
  return { from: offset + from, to: offset + to, lines: changed };
}

/** Line where the evaluation of a position goes: below the move and its comment. */
function evaluationLine({ move, line, target }: RecordPosition, block: ShogiBlock): number {
  const blockLines = block.text.split('\n');
  if (move) return Math.max(move.sourceLine, ...move.commentLines, ...move.evaluationLines) + 1;
  if (block.format !== 'kif') {
    // Below the position, where even programs that do not know about comments ignore it.
    while (blockLines.length && !blockLines[blockLines.length - 1].trim()) blockLines.pop();
    return blockLines.length;
  }
  const { commentLines } = target;
  if (commentLines.length) return commentLines[commentLines.length - 1] + 1;
  return startCommentLine(line, blockLines.length);
}

/** Works out how to add evaluations to a block. Positions that have one already are left as they are. */
export function writeEvaluations(markdown: string, block: ShogiBlock, evaluations: Evaluations): LineEdit {
  const inserted = new Map<number, string>();
  for (const position of listPositions(parseSource(block.text, block.format))) {
    const evaluation = evaluations.get(position.id);
    if (!evaluation || position.target.evaluation) continue;
    const text = formatEvaluation(evaluation, {
      turn: position.turn,
      previousTo: position.move?.to,
      isPreviousBest: isBestMove(position, evaluations) ?? false,
    });
    inserted.set(evaluationLine(position, block), block.indent + commentMarker(block.format) + text);
  }
  return editBlock(markdown, block, new Set(), inserted);
}

/** Works out how to remove every evaluation from a block. */
export function clearEvaluations(markdown: string, block: ShogiBlock): LineEdit {
  const removed = new Set<number>();
  for (const { target } of listPositions(parseSource(block.text, block.format))) {
    for (const idx of target.evaluationLines) removed.add(idx);
  }
  return editBlock(markdown, block, removed, new Map());
}
