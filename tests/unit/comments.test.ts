import * as assert from 'assert';
import { test } from 'node:test';

import { splitComment } from '../../src/comments/comment-links';
import { applyLineEdit, editComment } from '../../src/comments/edit-comment';
import type { KifViewerHandle } from '../../src/kif-viewer';
import { formatMovePath, parseMoveLink, resolveMoveLink } from '../../src/links/move-link';
import { extractShogiBlocks, findBlock, sourceKey } from '../../src/search/sources';
import { ViewerRegistry } from '../../src/search/viewer-registry';
import { parseKif } from '../../src/shogi/kif';
import { parseSource } from '../../src/shogi/parse-source';
import { enumerateLines } from '../../src/shogi/replay';
import type { MoveRef } from '../../src/shogi/types';

const START: MoveRef = { lineIndex: 0, moveIndex: -1 };

/** Comments of the starting position and of every move, as `line.move: comment`. */
function comments(kif: string): Record<string, string> {
  const { root } = parseKif(kif);
  const found: Record<string, string> = {};
  if (root.comment) found.start = root.comment;
  enumerateLines(root).forEach((line, lineIndex) => line.moves.forEach(({ n, comment }) => {
    if (comment) found[`${lineIndex}.${n}`] = comment;
  }));
  return found;
}

function edit(markdown: string, ref: MoveRef, comment: string, blockIndex = 0): string {
  const change = editComment(markdown, extractShogiBlocks(markdown)[blockIndex], ref, comment);
  assert.ok(change);
  return applyLineEdit(markdown, change);
}

test('keeps comments with a full-width colon and comments before a first move', () => {
  const kif = [
    '手合割：平手', '*開始局面：平手', '1 ７六歩(77)', '*評価：+200', '*最善', '2 ３四歩(33)', '3 ２六歩(27)',
    '変化：2手', '*変化の説明', '2 ８四歩(83)', '*続き',
  ].join('\n');
  assert.deepStrictEqual(comments(kif), {
    'start': '開始局面：平手',
    '0.1': '評価：+200\n最善',
    '1.2': '変化の説明\n続き',
  });
  assert.deepStrictEqual(parseKif(kif).header, { 手合割: '平手' });
});

test('adds, changes and removes comments without touching other lines', () => {
  const note = ['before', '```kif', '手合割：平手', '   1 ７六歩(77)', '   2 ３四歩(33)', '* old', '```', 'after'].join('\n');
  assert.strictEqual(edit(note, { lineIndex: 0, moveIndex: 0 }, 'A\n\n[[B]]：C'), [
    'before', '```kif', '手合割：平手', '   1 ７六歩(77)', '*A', '*', '*[[B]]：C', '   2 ３四歩(33)', '* old', '```', 'after',
  ].join('\n'));
  assert.strictEqual(edit(note, { lineIndex: 0, moveIndex: 1 }, 'new\n'), note.replace('* old', '* new'));
  assert.strictEqual(edit(note, { lineIndex: 0, moveIndex: 1 }, ' \n'), note.replace('* old\n', ''));
  assert.strictEqual(edit(note, START, 'S'), note.replace('   1 ', '*S\n   1 '));
});

test('writes comments into callouts, lists and notes with Windows line breaks', () => {
  const callout = ['> [!note]', '> ```kif', '> 1 ７六歩(77)', '> 変化：1手', '> 1 ２六歩(27)', '> ```'].join('\n');
  assert.strictEqual(edit(callout, { lineIndex: 1, moveIndex: 0 }, 'A\nB'), callout.replace('２六歩(27)', '２六歩(27)\n> *A\n> *B'));

  const list = ['- ```kif', '  1 ７六歩(77)', '  ```'].join('\r\n');
  assert.strictEqual(edit(list, { lineIndex: 0, moveIndex: 0 }, 'A'), list.replace('(77)', '(77)\r\n  *A'));

  const unclosed = '```kif\n1 ７六歩(77)';
  assert.strictEqual(edit(unclosed, { lineIndex: 0, moveIndex: 0 }, 'A'), `${unclosed}\n*A`);
});

test('joins a comment that is spread out and keeps the lines in between', () => {
  const note = ['```kif', '1 ７六歩(77)', '*A', '# memo', '*B', '```'].join('\n');
  assert.strictEqual(edit(note, { lineIndex: 0, moveIndex: 0 }, 'C'), ['```kif', '1 ７六歩(77)', '*C', '# memo', '```'].join('\n'));
});

test('tells identical blocks apart by their lines', () => {
  const block = '```kif\n1 ７六歩(77)\n```\n';
  const blocks = extractShogiBlocks(block + block);
  const key = sourceKey('kif', '1 ７六歩(77)');
  assert.strictEqual(findBlock(blocks, key, { start: 3, end: 5 }), blocks[1]);
  assert.strictEqual(findBlock(blocks, key, null), null);
  assert.strictEqual(findBlock(blocks.slice(0, 1), key, { start: 90, end: 99 }), blocks[0]);
  assert.strictEqual(findBlock(blocks, 'kif\nother', null), null);
});

test('finds wikilinks in comments', () => {
  assert.deepStrictEqual(splitComment('see [[note]] or [[a/b#move42|this]].\n[[c#d]] [x] [[]]'), [
    'see ', { linktext: 'note', label: 'note' }, ' or ', { linktext: 'a/b#move42', label: 'this' }, '.\n',
    { linktext: 'c#d', label: 'c > d' }, ' [x] [[]]',
  ]);
});

const TREE = [
  '1 ７六歩(77)', '2 ３四歩(33)', '3 ２六歩(27)', '4 ８四歩(83)',
  '変化：3手', '3 ６六歩(67)', '4 ８四歩(83)', '5 ７八銀(79)',
  '変化：5手', '5 ６八飛(28)',
  '変化：3手', '3 ７五歩(76)',
  '変化：1手', '1 ２六歩(27)',
].join('\n');

test('writes a link for every move and finds the move again', () => {
  const { root } = parseKif(TREE);
  const paths = enumerateLines(root).map((line, lineIndex) => line.moves.map((_, moveIndex) => {
    const path = formatMovePath(root, { lineIndex, moveIndex });
    const link = parseMoveLink(`#${path}`);
    assert.ok(link);
    assert.deepStrictEqual(resolveMoveLink(root, link), { lineIndex, moveIndex });
    return path;
  }));
  assert.deepStrictEqual(paths, [
    ['move1', 'move2', 'move3', 'move4'],
    ['var1/move1'],
    ['var3/move3', 'var3/move4', 'var3/move5'],
    ['var3/var5/move5'],
    ['var3-2/move3'],
  ]);
  assert.strictEqual(formatMovePath(root, START), 'move0');
  assert.deepStrictEqual(resolveMoveLink(root, { gameNumber: null, branches: [], moveNumber: 0 }), START);
});

test('reads links typed by hand and rejects other subpaths', () => {
  for (const subpath of ['#KIF2/var38-2/move42', '#kif 2/Var 38-2/Move 42', '#棋譜２／変化３８手－２／４２手目']) {
    assert.deepStrictEqual(parseMoveLink(subpath), { gameNumber: 2, branches: [{ start: 38, ordinal: 2 }], moveNumber: 42 });
  }
  assert.deepStrictEqual(parseMoveLink('#42手'), parseMoveLink('#move42'));
  for (const subpath of ['', '#heading', '#^42', '#42', '#move', '#move42b', '#remove42', '#var3', '#KIF2', '#42手の局面', '#変化3手']) assert.strictEqual(parseMoveLink(subpath), null);
  const { root } = parseKif(TREE);
  for (const subpath of ['#move5', '#var4/move4', '#var3-3/move3']) {
    const link = parseMoveLink(subpath);
    assert.ok(link);
    assert.strictEqual(resolveMoveLink(root, link), null);
  }
});

test('gives the viewer that replaces another its position', () => {
  const registry = new ViewerRegistry();
  const viewer = (ref: MoveRef) => {
    const state = { ref };
    const handle: KifViewerHandle = {
      container: { ownerDocument: {} } as HTMLElement,
      goTo: (next) => { state.ref = next; },
      currentRef: () => state.ref,
      source: parseSource(''),
      setBoardStyle: () => {},
      setPreferences: () => {},
      updateEvaluations: () => {},
    };
    return { state, handle };
  };
  const old = viewer({ lineIndex: 1, moveIndex: 2 });
  const remove = registry.add(old.handle, () => ({ path: 'a.md', key: 'old', lines: null }));
  registry.handOver(old.handle, { path: 'a.md', key: 'new', line: 4 });
  old.state.ref = { lineIndex: 1, moveIndex: 3 }; // The user moves on before the viewer is replaced.
  remove();

  const other = viewer(START);
  registry.add(other.handle, () => ({ path: 'a.md', key: 'new', lines: { start: 10, end: 20 } }));
  assert.deepStrictEqual(other.state.ref, START);
  const inCallout = viewer(START);
  registry.add(inCallout.handle, () => ({ path: 'a.md', key: 'new', lines: { start: 3, end: 9 } }));
  assert.deepStrictEqual(inCallout.state.ref, { lineIndex: 1, moveIndex: 3 });
});
