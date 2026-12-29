import * as assert from 'assert';
import { test } from 'node:test';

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
  state.includeSwapped = false; // 初期配置は先後を入れ替えても同じ形
  state.turn = 'W';
  assert.deepStrictEqual(runs(state), []);
});

test('an unrestricted board is an empty query', () => {
  const state = new QueryState();
  assert.ok(isEmptyQuery(state.toQuery()));
  state.loadPosition(parseSfen(START));
  state.setAllConditions(false);
  assert.ok(isEmptyQuery(state.toQuery()));
  state.toggleCondition(square(7, 7));
  assert.ok(!isEmptyQuery(state.toQuery()));
});

test('picked squares match a run of moves, and variations do not repeat it', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen('lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w -'));
  state.setAllConditions(false);
  state.toggleCondition(square(7, 6)); // 先手の歩
  state.toggleCondition(square(7, 7)); // 空き
  assert.deepStrictEqual(runs(state), [[0, 1, 4, false]]);
  assert.strictEqual(search(state)[0].positionCount, 6);
});

test('a match that begins inside a variation points at that variation', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen('9/7+B1/9/9/9/9/9/9/9 b -'));
  state.setAllConditions(false);
  state.toggleCondition(square(2, 2));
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

test('swapped sides are found unless turned off', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen('9/9/9/9/9/7P1/9/9/9 b -')); // 後手の８四歩を先手側から見た形
  state.setAllConditions(false);
  state.toggleCondition(square(2, 6));
  assert.deepStrictEqual(runs(state), [[0, 4, 4, true]]);
  state.includeSwapped = false;
  assert.deepStrictEqual(runs(state), []);
});

test('loading a position leaves hands and the side to move out of the conditions', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen(START.replace(' b ', ' w ')));
  assert.deepStrictEqual([state.handMode, state.turn], ['ignore', null]);
  assert.deepStrictEqual(runs(state), [[0, 0, 0, false]]);
  state.turn = 'W';
  state.loadPosition(parseSfen(START));
  assert.strictEqual(state.turn, 'W'); // 選んだ条件は読み込みで変わらない
});

const conditions = (state: QueryState) => state.cells.flatMap((cell, idx) => (cell.isCondition ? [idx] : []));

test('a range copies the state of its first square and can be redrawn', () => {
  const state = new QueryState();
  state.toggleCondition(square(1, 1));
  state.toggleCondition(square(9, 9));
  state.extendConditions(square(7, 6));
  assert.strictEqual(conditions(state).length, 1 + 3 * 4);
  state.extendConditions(square(8, 8)); // 引き直すと前の矩形は消える
  assert.deepStrictEqual(conditions(state), [square(1, 1), square(9, 8), square(8, 8), square(9, 9), square(8, 9)].sort((a, b) => a - b));
  state.toggleCondition(square(9, 9));
  state.extendConditions(square(8, 8));
  assert.deepStrictEqual(conditions(state), [square(1, 1)]);
});

test('moves pieces between the board, hands and the box', () => {
  const state = new QueryState();
  assert.strictEqual(state.boxCount('歩'), 18);
  assert.ok(state.movePiece({ type: 'box', kind: '角' }, { type: 'square', square: 40 }));
  assert.deepStrictEqual(state.pieceAt({ type: 'square', square: 40 }), { side: 'B', kind: '角' });
  assert.deepStrictEqual(conditions(state), [40]);
  state.togglePromotion(40);
  assert.ok(state.movePiece({ type: 'square', square: 40 }, { type: 'hand', side: 'W' }));
  assert.deepStrictEqual([state.handCount('W', '角'), state.boxCount('角')], [1, 1]);
  assert.ok(state.movePiece({ type: 'hand', side: 'W', kind: '角' }, { type: 'square', square: 0 }));
  assert.deepStrictEqual(state.pieceAt({ type: 'square', square: 0 }), { side: 'W', kind: '角' });
  // 駒のあるマスに置くと、元の駒は駒箱に戻る
  assert.ok(state.movePiece({ type: 'box', kind: '玉' }, { type: 'square', square: 0 }));
  assert.deepStrictEqual([state.boxCount('角'), state.boxCount('玉')], [2, 1]);
  assert.ok(!state.movePiece({ type: 'square', square: 0 }, { type: 'hand', side: 'B' })); // 玉は持駒にできない
  assert.ok(state.movePiece({ type: 'square', square: 0 }, { type: 'box' }));
  assert.strictEqual(state.boxCount('玉'), 2);
  assert.ok(!state.movePiece({ type: 'hand', side: 'B', kind: '歩' }, { type: 'square', square: 1 })); // 持っていない駒
});

test('resetting sets up the starting position without conditions', () => {
  const state = new QueryState();
  state.movePiece({ type: 'box', kind: '角' }, { type: 'hand', side: 'B' });
  state.reset();
  assert.ok(isEmptyQuery(state.toQuery()));
  assert.deepStrictEqual([state.handCount('B', '角'), state.boxCount('歩'), state.boxCount('玉')], [0, 0, 0]);
  state.setAllConditions(true);
  assert.deepStrictEqual(runs(state), [[0, 0, 0, false]]);
});

test('a condition moves along with its piece', () => {
  const state = new QueryState();
  state.loadPosition(parseSfen(START));
  const from = square(7, 7);
  const to = square(7, 6);
  state.setAllConditions(false);
  state.toggleCondition(from);
  state.movePiece({ type: 'square', square: from }, { type: 'square', square: to });
  assert.deepStrictEqual(conditions(state), [to]);
  state.setAllConditions(true);
  state.movePiece({ type: 'square', square: to }, { type: 'square', square: from });
  assert.strictEqual(conditions(state).length, 81);
});

test('turning a piece over goes through both sides and promotion', () => {
  const state = new QueryState();
  state.movePiece({ type: 'box', kind: '銀' }, { type: 'square', square: 0 });
  const seen = Array.from({ length: 4 }, () => {
    state.turnOver(0);
    const piece = state.pieceAt({ type: 'square', square: 0 });
    return `${piece?.side}${piece?.kind}`;
  });
  assert.deepStrictEqual(seen, ['B成銀', 'W銀', 'W成銀', 'B銀']);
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
    { format: 'kif', text: '1 ７六歩(77)', line: 1, indent: '' },
    { format: 'sfen', text: ' 9/9/9 b -', line: 10, indent: '> ' },
    { format: 'bod', text: '  後手番', line: 14, indent: '  ' },
  ]);
  assert.strictEqual(sourceKey('bod', '  後手番\n'), sourceKey('bod', '後手番'));
});

test('decodes KIF files in UTF-8 and Shift_JIS', () => {
  const bytes = (...values: number[]) => new Uint8Array(values).buffer;
  assert.strictEqual(decodeKifFile(bytes(0xef, 0xbb, 0xbf, 0xe6, 0xad, 0xa9)), '歩');
  assert.strictEqual(decodeKifFile(bytes(0x95, 0xe0)), '歩');
});
