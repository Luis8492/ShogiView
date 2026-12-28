import type { Side } from '../shogi/types';
import { HAND_KINDS, RECORD_SIZE, SQUARE_COUNT, decodePiece, handOffset } from './encoding';
import { renderPiece } from './piece-text';
import type { GameHit, HitRun, IndexedGame } from './position-index';

const PAGE_SIZE = 30;
const MAX_RUNS_SHOWN = 8;

export type OpenHit = (game: IndexedGame, run: HitRun, event: MouseEvent) => void;

function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
}

function gameTitle(game: IndexedGame): string {
  return game.path.split('/').pop()?.replace(/\.md$/, '') ?? game.path;
}

function gameDetails({ header }: IndexedGame): string {
  const sente = header['先手'] ?? header['下手'];
  const gote = header['後手'] ?? header['上手'];
  const players = sente || gote ? `▲${sente ?? '?'} △${gote ?? '?'}` : '';
  return [players, header['棋戦'], header['開始日時'] ?? header['対局日']].filter(Boolean).join(' · ');
}

function runLabel(run: HitRun): string {
  const isRange = run.lastMove > run.firstMove;
  let label: string;
  if (isRange) label = `Moves ${run.firstMove}–${run.lastMove}`;
  else label = run.firstMove === 0 ? 'Start' : `Move ${run.firstMove}`;
  if (run.lineIndex > 0) label += ' (variation)';
  if (run.swapped) label += ' (swapped)';
  return label;
}

function renderDiagram(parent: HTMLElement, { positions }: IndexedGame, positionId: number): void {
  const base = positionId * RECORD_SIZE;
  const renderHand = (side: Side) => {
    const text = HAND_KINDS.map((kind, kindIndex) => {
      const count = positions[base + handOffset(side, kindIndex)];
      return count ? kind + (count > 1 ? count : '') : '';
    }).join('');
    parent.createDiv({ cls: 'shogi-search-diagram-hand', text: `${side === 'B' ? '▲' : '△'}${text || 'なし'}` });
  };
  renderHand('W');
  const grid = parent.createDiv({ cls: 'shogi-search-diagram-board' });
  for (let square = 0; square < SQUARE_COUNT; square++) {
    const cell = grid.createDiv({ cls: 'shogi-search-diagram-cell' });
    const piece = decodePiece(positions[base + square]);
    if (piece) renderPiece(cell, piece);
  }
  renderHand('B');
}

/** The list of games found, each with a diagram of its first match. */
export class SearchResults {
  private readonly status: HTMLElement;
  private readonly list: HTMLElement;

  constructor(container: HTMLElement, private readonly open: OpenHit) {
    this.status = container.createDiv({ cls: 'shogi-search-status', attr: { 'aria-live': 'polite' } });
    this.list = container.createDiv({ cls: 'shogi-search-results' });
  }

  showMessage(text: string): void {
    this.status.setText(text);
    this.list.empty();
  }

  /** Reports progress without removing the results already on screen. */
  showProgress(text: string): void {
    this.status.setText(text);
  }

  show(hits: GameHit[]): void {
    this.list.empty();
    if (!hits.length) {
      this.status.setText('No matching positions.');
      return;
    }
    const positionCount = hits.reduce((sum, hit) => sum + hit.positionCount, 0);
    this.status.setText(`${plural(hits.length, 'game')}, ${plural(positionCount, 'position')}`);
    this.showPage(hits, 0);
  }

  private showPage(hits: GameHit[], start: number): void {
    const end = start + PAGE_SIZE;
    for (const hit of hits.slice(start, end)) this.renderHit(hit);
    if (end >= hits.length) return;
    const more = this.list.createEl('button', { text: `Show more (${hits.length - end} left)`, attr: { type: 'button' } });
    more.onclick = () => {
      more.remove();
      this.showPage(hits, end);
    };
  }

  private renderHit({ game, runs }: GameHit): void {
    const item = this.list.createDiv({ cls: 'shogi-search-result' });
    const diagram = item.createEl('button', {
      cls: 'shogi-search-diagram',
      attr: { type: 'button', 'aria-label': `Open ${gameTitle(game)} at the first match` },
    });
    renderDiagram(diagram, game, runs[0].positionId);
    diagram.onclick = (event) => this.open(game, runs[0], event);

    const body = item.createDiv({ cls: 'shogi-search-result-body' });
    body.createDiv({ cls: 'shogi-search-result-title', text: gameTitle(game), attr: { title: game.path } });
    const details = gameDetails(game);
    if (details) body.createDiv({ cls: 'shogi-search-result-details', text: details });
    const list = body.createDiv({ cls: 'shogi-search-runs' });
    for (const run of runs.slice(0, MAX_RUNS_SHOWN)) {
      const button = list.createEl('button', { text: runLabel(run), attr: { type: 'button' } });
      button.onclick = (event) => this.open(game, run, event);
    }
    if (runs.length > MAX_RUNS_SHOWN) {
      list.createSpan({ cls: 'shogi-search-result-details', text: `+${runs.length - MAX_RUNS_SHOWN} more` });
    }
  }
}
