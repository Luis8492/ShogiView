import * as assert from 'assert';
import test from 'node:test';

import { GameHit, PositionIndex, indexGame } from '../../src/search/position-index';
import { QueryState } from '../../src/search/query-state';
import { isEmptyQuery } from '../../src/search/query';
import { decodeKifFile, extractShogiBlocks, sourceKey } from '../../src/search/sources';
import { parseSfen } from '../../src/shogi/sfen';

const START = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1';
const RECORD = [
  '先手：A',
  '後手：B',
  '   1 ７六歩(77)',
  '   2 ３四歩(33)',
  '   3 ６六歩(67)',
  '   4 ８四歩(83)',
  '',
  '変化：3手',
  '   3 ２二角成(88)',
  '   4 同　銀(31)',
].join('\n');

// Squares count from ９一 in reading order.
const square = (file: number, rank: number) => (rank - 1) * 9 + (9 - file);

function search(state: QueryState): GameHit[] {
  const index = new PositionIndex();
  index.set('game.md', [indexGame({ path: 'game.md', blockIndex: 0 }, RECORD, 'kif')]);
  return index.search(state.toQuery());
}

function runs(state: QueryState) {
  return search(state).flatMap((hit) => hit.runs.map((run) => [run.lineIndex, run.firstMove, run.lastMove, run.swapped]));
}

test('a loaded position matches only itself', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen(START));
  assert.deepStrictEqual(runs(state), [[0, 0, 0, false]]);
  state.turn = 'W';
  assert.deepStrictEqual(runs(state), []);
});

test('an unrestricted board is an empty query', () => {
  const state = new QueryState();
  assert.ok(isEmptyQuery(state.toQuery()));
  state.loadPosition(parseSfen(START));
  state.deselectAll();
  assert.ok(isEmptyQuery(state.toQuery()));
  state.applyTool(square(7, 7), 'toggle');
  assert.ok(!isEmptyQuery(state.toQuery()));
});

test('picked squares match a run of moves, and variations do not repeat it', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen('lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w -'));
  state.deselectAll();
  state.applyTool(square(7, 6), 'toggle'); // 先手の歩
  state.applyTool(square(7, 7), 'toggle'); // 空き
  assert.deepStrictEqual(runs(state), [[0, 1, 4, false]]);
  assert.strictEqual(search(state)[0].positionCount, 6);
});

test('a match that begins inside a variation points at that variation', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen('9/7+B1/9/9/9/9/9/9/9 b -'));
  state.deselectAll();
  state.applyTool(square(2, 2), 'toggle');
  const [hit] = search(state);
  assert.deepStrictEqual(hit.runs.map((run) => [run.lineIndex, run.moveIndex, run.firstMove]), [[1, 0, 3]]);
});

test('hands match by minimum or exact count', () => {
  const state = new QueryState();
  state.hands.B[1] = 1; // 角
  assert.ok(isEmptyQuery(state.toQuery()));
  state.handMode = 'at-least';
  assert.deepStrictEqual(runs(state), [[1, 3, 4, false]]);
  state.handMode = 'exact';
  assert.deepStrictEqual(runs(state), [[1, 3, 3, false]]); // 4手目で後手も角を持つ
});

test('swapped sides are found only on request', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen('9/9/9/9/9/7P1/9/9/9 b -')); // 後手の８四歩を先手側から見た形
  state.deselectAll();
  state.applyTool(square(2, 6), 'toggle');
  assert.deepStrictEqual(runs(state), []);
  state.includeSwapped = true;
  assert.deepStrictEqual(runs(state), [[0, 4, 4, true]]);
});

test('placing the same piece twice removes the condition', () => {
  const state = new QueryState();
  state.applyTool(0, 1);
  assert.deepStrictEqual(state.cells[0], { code: 1, isCondition: true });
  state.applyTool(0, 1);
  assert.strictEqual(state.cells[0].isCondition, false);
});

test('finds shogi blocks in notes, quotes and lists but not inside other blocks', () => {
  const markdown = [
    '# Note',
    '```kif',
    '1 ７六歩(77)',
    '```',
    '````markdown',
    '```kif',
    'an example, not a record',
    '```',
    '````',
    '> [!note]',
    '> ```sfen',
    '> 9/9/9 b -',
    '> ```',
    '- item',
    '  ~~~bod',
    '  後手番',
    '  ~~~',
    '```js',
    '```',
  ].join('\r\n');
  assert.deepStrictEqual(extractShogiBlocks(markdown), [
    { format: 'kif', text: '1 ７六歩(77)', line: 1 },
    { format: 'sfen', text: ' 9/9/9 b -', line: 10 },
    { format: 'bod', text: '  後手番', line: 14 },
  ]);
  assert.strictEqual(sourceKey('bod', '  後手番\n'), sourceKey('bod', '後手番'));
});

test('decodes KIF files in UTF-8 and Shift_JIS', () => {
  const bytes = (...values: number[]) => new Uint8Array(values).buffer;
  assert.strictEqual(decodeKifFile(bytes(0xef, 0xbb, 0xbf, 0xe6, 0xad, 0xa9)), '歩');
  assert.strictEqual(decodeKifFile(bytes(0x95, 0xe0)), '歩');
});
