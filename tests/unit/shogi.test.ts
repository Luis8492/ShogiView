import * as assert from 'assert';
import { test } from 'node:test';

import { parseSource } from '../../src/shogi/parse-source';
import { playLine, walkPositions } from '../../src/shogi/replay';
import { parseSfen, toSfen } from '../../src/shogi/sfen';
import type { SourceFormat } from '../../src/shogi/types';

function sfens(text: string, format: SourceFormat = 'kif'): string[] {
  const result: string[] = [];
  walkPositions(parseSource(text, format), ({ position }) => result.push(toSfen(position)));
  return result;
}

function last<T>(items: T[]): T {
  return items[items.length - 1];
}

test('replays captures, promotions, drops and 同', () => {
  const positions = sfens([
    '手合割：平手',
    '   1 ７六歩(77)   ( 0:01/00:00:01)',
    '   2 ３四歩(33)   ( 0:01/00:00:01)',
    '   3 ２二角成(88)   ( 0:01/00:00:02)',
    '   4 同　銀(31)   ( 0:01/00:00:02)',
    '   5 ４五角打   ( 0:01/00:00:03)',
  ].join('\n'));
  assert.deepStrictEqual(positions, [
    'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b -',
    'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w -',
    'lnsgkgsnl/1r5b1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL b -',
    'lnsgkgsnl/1r5+B1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/7R1/LNSGKGSNL w B',
    'lnsgkg1nl/1r5s1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/7R1/LNSGKGSNL b Bb',
    'lnsgkg1nl/1r5s1/pppppp1pp/6p2/5B3/2P6/PP1PPPPPP/7R1/LNSGKGSNL w b',
  ]);
});

test('tells what the last move of a line did to the board', () => {
  const source = parseSource([
    '1 ７六歩(77)',
    '2 ３四歩(33)',
    '3 ２二角成(88)',
    '4 同　銀(31)',
    '5 ４五角打',
    '変化：3手',
    '3 ２六歩(27)',
  ].join('\n'), 'kif');
  const { root } = source;
  const [first, second, third, fourth] = root.moves;
  const lastMoveAfter = (count: number) => playLine(source, root, count).lastMove;

  assert.strictEqual(lastMoveAfter(0), null);
  assert.deepStrictEqual(lastMoveAfter(1), {
    move: first, previous: null, to: { f: 7, r: 6 }, from: { f: 7, r: 7 }, kindBefore: '歩', captured: null,
  });
  const promotion = lastMoveAfter(3);
  assert.strictEqual(promotion?.move, third);
  assert.strictEqual(promotion?.previous, second);
  assert.strictEqual(promotion?.kindBefore, '角');
  assert.deepStrictEqual(promotion?.captured, { side: 'W', kind: '角' });
  const drop = lastMoveAfter(5);
  assert.strictEqual(drop?.previous, fourth);
  assert.strictEqual(drop?.from, undefined);

  // The first move of a variation follows a move of its parent line.
  const [variation] = [...second.variations, ...third.variations];
  assert.strictEqual(playLine(source, variation, 1).lastMove?.previous, second);
});

test('starts handicap games from the reduced board with gote to move', () => {
  const positions = sfens('手合割：飛香落ち\n上手：A\n下手：B\n1 ３四歩(33)\n2 ７六歩(77)\n');
  assert.strictEqual(positions[0], 'lnsgkgsn1/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w -');
  assert.strictEqual(last(positions), 'lnsgkgsn1/7b1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w -');
});

test('reads 竜 and the one-character names of promoted pieces in moves', () => {
  const start = [
    '後手の持駒：なし',
    '| ・ ・ ・ ・v玉 ・ ・ ・ ・|一',
    ...Array(6).fill('| ・ ・ ・ ・ ・ ・ ・ ・ ・|'),
    '| ・ ・ ・ ・ ・ ・ ・ 龍 ・|八',
    '| ・ ・ ・ ・ 玉 ・ 全 ・ ・|九',
    '先手の持駒：なし',
  ].join('\n');
  assert.strictEqual(last(sfens(`${start}\n1 ２三竜(28)\n`)), '4k4/9/7+R1/9/9/9/9/9/4K1+S2 w -');
  assert.strictEqual(last(sfens(`${start}\n1 ３八全(39)\n`)), '4k4/9/9/9/9/9/9/6+S+R1/4K4 w -');
});

test('starts from the diagram at the top of a KIF record', () => {
  const text = [
    '手合割：その他',
    '後手の持駒：飛二　金　歩十八',
    '  ９ ８ ７ ６ ５ ４ ３ ２ １',
    '+---------------------------+',
    '| ・ ・ ・ ・v玉 ・ ・ ・ ・|一',
    ...Array(8).fill('| ・ ・ ・ ・ ・ ・ ・ ・ ・|'),
    '+---------------------------+',
    '先手の持駒：金二',
    '後手番',
    '   1 ６二玉(51)',
    '   2 ６三金打',
  ].join('\n');
  assert.deepStrictEqual(sfens(text), [
    '4k4/9/9/9/9/9/9/9/9 w 2G2rg18p',
    '9/3k5/9/9/9/9/9/9/9 b 2G2rg18p',
    '9/3k5/3G5/9/9/9/9/9/9 w G2rg18p',
  ]);
});

test('reads counted hands and one-character promoted pieces in BOD', () => {
  const text = [
    '後手の持駒：飛 角 銀二 歩１２',
    '| ・ ・ ・ ・v玉 ・ ・ ・ ・|一',
    '| ・v杏 ・ ・ 全 ・ ・ 圭 竜|二',
    '|v歩 ・ ・ ・ ・ ・ ・ ・ ・|三',
    ...Array(6).fill('| ・ ・ ・ ・ ・ ・ ・ ・ ・|'),
    '先手の持駒：なし',
    '後手番',
  ].join('\n');
  assert.deepStrictEqual(sfens(text, 'bod'), ['4k4/1+l2+S2+N+R/p8/9/9/9/9/9/9 w rb2s12p']);
});

test('places CSA pieces listed square by square on the right file', () => {
  assert.deepStrictEqual(sfens('P+77FU59OU00KI\nP-51OU\n-', 'csa'), ['4k4/9/9/9/9/9/2P6/9/4K4 w G']);
});

test('SFEN round-trips, with or without the USI prefix', () => {
  const sfen = 'ln5nl/1rk2bg2/3p1gspp/pSP1p1p2/5P1PP/Pp1BP1S2/1P1PG1P2/K1G3+r2/LNs5L w NPp';
  assert.strictEqual(toSfen(parseSfen(sfen)), sfen);
  assert.strictEqual(toSfen(parseSfen(`position sfen ${sfen} 42`)), sfen);
  assert.throws(() => parseSfen('not a position'));
});
