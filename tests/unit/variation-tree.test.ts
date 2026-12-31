import * as assert from 'assert';
import { test } from 'node:test';

import { parseKif } from '../../src/shogi/kif';
import { buildMoveTree } from '../../src/variation-tree';

test('writes the moves of the variation tree in short', () => {
  const { nodes, rootId } = buildMoveTree(parseKif([
    '1 ７六歩(77)', '2 ３四歩(33)', '3 ２二角成(88)', '4 同　銀(31)', '5 ５五角打', '6 ３三銀不成(22)', '変化：3手', '3 ６六歩(67)',
  ].join('\n')).root);
  assert.deepStrictEqual(Object.values(nodes).map(({ ply, label }) => `${ply} ${label}`), [
    '0 開始', '1 76歩', '2 34歩', '3 22角成', '4 同銀', '5 55角打', '6 33銀不成', '3 66歩',
  ]);
  assert.strictEqual(nodes[rootId].childIds.length, 1);
});
