import * as assert from 'assert';
import { test } from 'node:test';

import { applyLineEdit, editComment } from '../../src/comments/edit-comment';
import { IllegalMoveError, UsiClient, parseInfo } from '../../src/engine/usi';
import type { SearchRequest, SearchResult, UsiPort } from '../../src/engine/usi';
import { AnalysisStore } from '../../src/evaluation/analysis';
import type { Engine } from '../../src/evaluation/analysis';
import { clearEvaluations, writeEvaluations } from '../../src/evaluation/edit-evaluations';
import { evalPosition, formatScore, mateScore } from '../../src/evaluation/evaluation';
import type { Evaluation } from '../../src/evaluation/evaluation';
import { formatEvaluation, isEvaluationLine, readEvaluation } from '../../src/evaluation/evaluation-comment';
import { evaluationOf, judgePosition, listPositions, recordKey } from '../../src/evaluation/record-positions';
import { extractShogiBlocks } from '../../src/search/sources';
import { parseSource } from '../../src/shogi/parse-source';

const NONE = new Map<string, Evaluation>();

/** Evaluations in a record, by the id of their position. */
function scores(text: string, format: 'kif' | 'sfen' | 'bod' | 'csa' = 'kif'): Record<string, string> {
  const found: Record<string, string> = {};
  for (const position of listPositions(parseSource(text, format))) {
    const evaluation = evaluationOf(position, NONE);
    if (evaluation) found[position.id] = formatScore(evaluation);
  }
  return found;
}

function edit(markdown: string, plan: typeof clearEvaluations): string {
  return applyLineEdit(markdown, plan(markdown, extractShogiBlocks(markdown)[0]));
}

test('reads evaluations as ShogiGUI writes them', () => {
  assert.deepStrictEqual(
    readEvaluation(['*解析 0 ○ 候補1 時間 00:08.8 深さ 25/29 ノード数 48676400 評価値 -253 読み筋 △５四歩(53) ▲３五歩(36)']),
    {
      score: -253,
      best: { to: { f: 5, r: 4 }, from: { f: 5, r: 3 }, kind: '歩', promoted: false, drop: false },
      depth: '25/29',
      nodes: 48676400,
      milliseconds: 8800,
    },
  );
  const mate = readEvaluation(['*解析 0  候補1 時間 00:08.8 深さ 16/19 ノード数 1 評価値 +詰 31 読み筋 ▲５五桂打 △５二玉(43)']);
  assert.strictEqual(mate?.score, mateScore(1, 31));
  assert.deepStrictEqual(mate?.best, { to: { f: 5, r: 5 }, from: undefined, kind: '桂', promoted: false, drop: true });
  assert.strictEqual(readEvaluation(['*解析 0  時間 00:01.0 深さ 3 ノード数 1 評価値 -詰 4'])?.score, mateScore(-1, 4));
  assert.strictEqual(formatScore(readEvaluation(['*解析 0  評価値 -詰']) as Evaluation), 'Gote mates');

  // A recapture, and a promotion.
  assert.deepStrictEqual(readEvaluation(['*解析 0  評価値 1 読み筋 ▲同　銀成(88) △１一玉(12)'], { f: 2, r: 2 })?.best, {
    to: { f: 2, r: 2 }, from: { f: 8, r: 8 }, kind: '銀', promoted: true, drop: false,
  });
});

test('prefers the deepest line of several moves, and ignores moves that were considered instead of the last one', () => {
  assert.strictEqual(readEvaluation([
    '*Engines 0 Suisho5',
    '*候補手 0  時間 00:03.8 深さ 30/40 ノード数 1 評価値 999 読み筋 ▲２六歩(27)',
    '*解析 0  候補1 時間 00:01.1 深さ 19/16 ノード数 1 評価値 0 読み筋 ▲３八銀(39)',
    '*解析 0  候補2 時間 00:01.1 深さ 20/22 ノード数 1 評価値 245 読み筋 ▲４八銀(39)',
    '*解析 0  候補3 時間 00:01.1 深さ 20/22 ノード数 1 評価値 240 読み筋 ▲６八玉(59)',
    '*対局 時間 00:01.1 深さ 40/40 ノード数 1 評価値 77 読み筋 ▲６八玉(59)',
  ])?.score, 245);
});

test('reads evaluations from ShogiBoard and leaves other comments alone', () => {
  assert.strictEqual(readEvaluation(['評価値 −120 【悪手】 読み筋 ☗２六歩☖８四歩'])?.score, -120);
  assert.deepStrictEqual(readEvaluation(['評価値 +35 読み筋 ☗２六歩☖８四歩'])?.best, {
    to: { f: 2, r: 6 }, from: undefined, kind: '歩', promoted: false, drop: false,
  });
  assert.strictEqual(formatScore(readEvaluation(['評価値 後手5手詰']) as Evaluation), 'Gote mates in 5');
  assert.strictEqual(formatScore(readEvaluation(['評価値 先手勝ち']) as Evaluation), 'Sente wins');
  for (const text of ['評価値 +200くらい', '評価値 +200 だけど指しにくい', '評価：+200', '解析 0 評価値 3', '#推奨手[708]▲９二馬', '*解析した']) {
    assert.strictEqual(isEvaluationLine(text), false, text);
  }
});

test('writes evaluations so that they can be read again', () => {
  const evaluation: Evaluation = {
    score: 32, depth: '18/25', nodes: 1984834, milliseconds: 61540,
    best: { to: { f: 2, r: 2 }, from: { f: 8, r: 8 }, kind: '角', promoted: true, drop: false },
  };
  const text = formatEvaluation(evaluation, { turn: 'B', isPreviousBest: true });
  assert.strictEqual(text, '*解析 0 ○ 時間 01:01.5 深さ 18/25 ノード数 1984834 評価値 32 読み筋 ▲２二角成(88)');
  assert.deepStrictEqual(readEvaluation([text]), { ...evaluation, milliseconds: 61500 });

  const context = { turn: 'W', previousTo: { f: 2, r: 2 }, isPreviousBest: false } as const;
  const best = { to: { f: 2, r: 2 }, from: { f: 3, r: 1 }, kind: '銀', promoted: false, drop: false } as const;
  assert.strictEqual(formatEvaluation({ score: mateScore(-1, 7), mate: 7, best }, context), '*解析 0  評価値 -詰 7 読み筋 △同　銀(31)');
  assert.ok(formatEvaluation({ score: 0, best: { ...best, to: { f: 2, r: 7 }, from: { f: 2, r: 6 } } }, context).endsWith('評価値 0 読み筋 △２七銀不成(26)'));
});

const GAME = ['手合割：平手', '1 ７六歩(77)', '*my note', '2 ３四歩(33)', '3 ２二角成(88)', '変化：2手', '*branch', '2 ８四歩(83)'].join('\n');

test('adds evaluations below moves and comments, and removes them again', () => {
  const best = { to: { f: 2, r: 2 }, from: { f: 8, r: 8 }, kind: '角', promoted: true, drop: false } as const;
  const evaluations = new Map<string, Evaluation>([
    ['0.-1', { score: 30 }], ['0.0', { score: 20 }], ['0.1', { score: 40, best }], ['0.2', { score: -900 }], ['1.0', { score: 50 }],
  ]);
  for (const quote of ['', '> ']) {
    const note = ['before', '```kif', ...GAME.split('\n'), '```', 'after'].map((line) => quote + line).join('\n');
    const saved = edit(note, (markdown, block) => writeEvaluations(markdown, block, evaluations));
    assert.strictEqual(saved, [
      'before', '```kif', '手合割：平手', '**解析 0  評価値 30', '1 ７六歩(77)', '*my note', '**解析 0  評価値 20',
      '2 ３四歩(33)', '**解析 0  評価値 40 読み筋 ▲２二角成(88)', '3 ２二角成(88)', '**解析 0 ○ 評価値 -900',
      '変化：2手', '*branch', '2 ８四歩(83)', '**解析 0  評価値 50', '```', 'after',
    ].map((line) => quote + line).join('\n'));
    const text = extractShogiBlocks(saved)[0].text;
    assert.deepStrictEqual(scores(text), { '0.-1': '+30', '0.0': '+20', '0.1': '+40', '0.2': '−900', '1.0': '+50' });
    assert.strictEqual(recordKey(parseSource(text)), recordKey(parseSource(GAME)));

    // The comment is shown without the evaluation, and changing it keeps the evaluation.
    assert.strictEqual(parseSource(text).root.moves[0].comment, 'my note');
    const change = editComment(saved, extractShogiBlocks(saved)[0], { lineIndex: 0, moveIndex: 0 }, '');
    assert.ok(change);
    assert.strictEqual(applyLineEdit(saved, change), saved.replace(`${quote}*my note\n`, ''));

    assert.strictEqual(edit(saved, (markdown, block) => writeEvaluations(markdown, block, new Map([['0.0', { score: 1 }]]))), saved);
    assert.strictEqual(edit(saved, clearEvaluations), note);
    assert.strictEqual(edit(note, clearEvaluations), note);
  }
});

test('stores the evaluation of a single position below it', () => {
  const blocks: ['sfen' | 'bod' | 'csa', string, string][] = [
    ['sfen', '4k4/9/9/9/9/9/9/9/4K4 b G 1', '**解析 0  評価値 -5'],
    ['bod', '先手の持駒：なし\n|v香v桂v銀v金v玉v金v銀v桂v香|一\n後手番', '**解析 0  評価値 -5'],
    ['csa', 'P1-KY-KE-GI-KI-OU-KI-GI-KE-KY\n+', "'**解析 0  評価値 -5"],
  ];
  for (const [format, text, line] of blocks) {
    const note = `\`\`\`${format}\r\n${text.split('\n').join('\r\n')}\r\n\r\n\`\`\``;
    const saved = edit(note, (markdown, block) => writeEvaluations(markdown, block, new Map([['0.-1', { score: -5 }]])));
    assert.strictEqual(saved, note.replace('\r\n\r\n', `\r\n${line}\r\n\r\n`));
    const block = extractShogiBlocks(saved)[0];
    assert.deepStrictEqual(scores(block.text, format), { '0.-1': '−5' });
    assert.deepStrictEqual(parseSource(block.text, format).initialBoard, parseSource(text, format).initialBoard);
    assert.strictEqual(edit(saved, clearEvaluations), note);
  }
});

test('judges moves by the change of the winning rate', () => {
  const source = parseSource([
    '**解析 0  評価値 0 読み筋 ▲７六歩(77)', '1 ７六歩(77)', '**解析 0  評価値 50 読み筋 △８四歩(83)',
    '2 ３四歩(33)', '**解析 0  評価値 500', '3 ２六歩(27)', '**解析 0  評価値 -500', '4 ８四歩(83)', '5 ６八銀(79)', '**解析 0  評価値 0',
  ].join('\n'));
  assert.deepStrictEqual(listPositions(source).map((position) => judgePosition(position, NONE)), [
    null, { side: 'B', judgement: 'best' }, { side: 'W', judgement: 'mistake' }, { side: 'B', judgement: 'blunder' }, null, null,
  ]);
  assert.strictEqual(evalPosition(0, 'rate'), 0.5);
  assert.strictEqual(evalPosition(1000, 'score'), 0.75);
  assert.strictEqual(evalPosition(-9999, 'score'), 0);
});

test('turns the scores of the engine to the point of view of sente', () => {
  assert.deepStrictEqual(parseInfo('info depth 15 seldepth 18 score cp -34 nodes 649165 nps 1 time 544 pv 8c8d', -1), {
    depth: '15/18', nodes: 649165, score: 34,
  });
  assert.deepStrictEqual(parseInfo('info depth 3 score mate 5 nodes 9 pv G*5b', -1), { depth: '3', nodes: 9, score: mateScore(-1, 5), mate: 5 });
  assert.deepStrictEqual(parseInfo('info depth 1 seldepth 0 score mate -0 nodes 0 pv resign', 1), {
    depth: '1/0', nodes: 0, score: mateScore(-1, 0), mate: 0,
  });
  assert.strictEqual(parseInfo('info depth 3 score cp 5 lowerbound nodes 1 pv 7g7f', 1), null);
  assert.strictEqual(parseInfo('info string score cp 5', 1), null);
});

test('talks to a USI engine', async () => {
  const sent: string[] = [];
  const answers: Record<string, string[]> = {
    'usi': ['id name test', 'usiok'],
    'isready': ['readyok'],
    'position bad': ['info string Error! : Illegal Input Move : 2h5e'],
    'go nodes 7': ['info depth 1 seldepth 2 score cp 10 nodes 5 pv 7g7f', 'bestmove 2g2f ponder 3c3d'],
  };
  const port: UsiPort = {
    onLine: () => {},
    post: (command) => {
      sent.push(command);
      for (const line of answers[command] ?? []) port.onLine(line);
    },
  };
  const client = new UsiClient(port);
  await client.init({ Threads: 1 });
  assert.deepStrictEqual(sent, ['usi', 'setoption name Threads value 1', 'isready']);
  assert.deepStrictEqual(await client.search({ position: 'startpos', sideSign: -1, nodes: 7 }), {
    depth: '1/2', nodes: 5, score: -10, bestMove: '2g2f',
  });
  await assert.rejects(client.search({ position: 'bad', sideSign: 1, nodes: 7 }), IllegalMoveError);
  answers['go nodes 7'] = [];
  const search = client.search({ position: 'startpos', sideSign: 1, nodes: 7 });
  client.fail(new Error('gone'));
  await assert.rejects(search, /gone/);
});

class FakeEngine implements Engine {
  static searches: string[] = [];
  static running = 0;

  async start(): Promise<void> { FakeEngine.running += 1; }

  async search({ position, nodes }: SearchRequest): Promise<SearchResult | null> {
    FakeEngine.searches.push(`${position} | ${nodes}`);
    if (position.includes('5e')) throw new IllegalMoveError(position);
    FakeEngine.onSearch?.();
    return { score: 10, bestMove: '7g7f' };
  }

  static onSearch: (() => void) | null = null;

  dispose(): void { FakeEngine.running -= 1; }
}

test('analyzes the positions without an evaluation, the main line first', async () => {
  const start = 'sfen lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1';
  const store = new AnalysisStore(() => new FakeEngine());
  const source = parseSource(GAME.replace('*my note', '**解析 0  評価値 20'));
  const analysis = store.get(source);
  const steps: string[] = [];
  analysis.subscribe(() => steps.push(analysis.progress ? `${analysis.progress.done}/${analysis.progress.total}` : 'end'));
  assert.strictEqual(await analysis.run(source, () => 7), 0);
  assert.deepStrictEqual(FakeEngine.searches, [
    `${start} | 7`, `${start} moves 7g7f 3c3d | 7`, `${start} moves 7g7f 3c3d 8h2b+ | 7`, `${start} moves 7g7f 8c8d | 7`,
  ]);
  assert.deepStrictEqual(steps, ['1/5', '2/5', '3/5', '4/5', '5/5', 'end']);
  assert.strictEqual(FakeEngine.running, 0);
  assert.deepStrictEqual(Array.from(analysis.results.keys()), ['0.-1', '0.1', '0.2', '1.0']);
  assert.deepStrictEqual(analysis.results.get('0.-1')?.best, {
    to: { f: 7, r: 6 }, from: { f: 7, r: 7 }, kind: '歩', promoted: false, drop: false,
  });
  // The same record with another comment has the same analysis, another record has not.
  assert.strictEqual(store.get(parseSource(GAME)), analysis);
  assert.notStrictEqual(store.get(parseSource('1 ２六歩(27)')), analysis);
});

test('stops at once, and works around illegal moves and boards without kings', async () => {
  const store = new AnalysisStore(() => new FakeEngine());
  const game = parseSource(GAME);
  const analysis = store.get(game);
  FakeEngine.onSearch = () => analysis.stop();
  await analysis.run(game, () => 7);
  FakeEngine.onSearch = null;
  assert.strictEqual(analysis.results.size, 0);
  assert.strictEqual(analysis.progress, null);
  assert.strictEqual(FakeEngine.running, 0);

  FakeEngine.searches = [];
  const illegal = parseSource('1 ５五飛(28)');
  await store.get(illegal).run(illegal, () => 7);
  assert.strictEqual(FakeEngine.searches[2], 'sfen lnsgkgsnl/1r5b1/ppppppppp/9/4R4/9/PPPPPPPPP/1B7/LNSGKGSNL w - 1 | 7');

  const problem = parseSource('4k4/9/9/9/9/9/9/9/9 b G 1', 'sfen');
  assert.strictEqual(await store.get(problem).run(problem, () => 7), 1);
});
