import { SCORE_LIMIT, evalPosition } from './evaluation';
import type { EvalUnit } from './evaluation';
import { evaluationOf, judgePosition } from './record-positions';
import type { Evaluations, RecordPosition } from './record-positions';

const HEIGHT = 170;
const PADDING = { top: 10, right: 12, bottom: 20, left: 46 };
const MIN_PLIES = 20;
const TICK_INTERVAL = 20;

/** Labels of the vertical axis, by their place on it. */
const SCALE: Record<EvalUnit, [number, string][]> = {
  rate: [[1, '100%'], [0.5, '50%'], [0, '0%']],
  score: [
    [1, `+${SCORE_LIMIT}`], [0.75, `+${SCORE_LIMIT / 2}`], [0.5, '0'], [0.25, `−${SCORE_LIMIT / 2}`], [0, `−${SCORE_LIMIT}`],
  ],
};

export interface GraphData {
  positions: RecordPosition[];
  /** The line on display, from the start of the game to its end. */
  path: RecordPosition[];
  current: RecordPosition;
  results: Evaluations;
  unit: EvalUnit;
}

export interface GraphOptions {
  goTo: (position: RecordPosition) => void;
  /** Texts to show while the pointer is over a position. */
  describe: (position: RecordPosition) => string[];
}

/** Lists the lines that are not on display, each starting where it leaves another one. */
function listBranches(positions: RecordPosition[], path: RecordPosition[]): RecordPosition[][] {
  const onPath = new Set(path);
  const byLine = new Map<RecordPosition['line'], RecordPosition[]>();
  for (const position of positions) {
    if (onPath.has(position)) continue;
    const branch = byLine.get(position.line);
    if (branch) branch.push(position);
    else byLine.set(position.line, position.parent ? [position.parent, position] : [position]);
  }
  return Array.from(byLine.values());
}

/** Shows how the evaluation changes in the course of the game. Selecting a position goes to it. */
export class EvaluationGraph {
  private readonly el: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private width = 0;
  private data: GraphData | null = null;

  constructor(container: HTMLElement, private readonly options: GraphOptions) {
    this.el = container.createDiv({ cls: 'evaluation-graph' });
    this.resizeObserver = new ResizeObserver(() => {
      if (this.el.clientWidth !== this.width) this.draw();
    });
    this.resizeObserver.observe(this.el);
  }

  show(data: GraphData): void {
    this.data = data;
    this.draw();
  }

  destroy(): void {
    this.resizeObserver.disconnect();
  }

  private draw(): void {
    this.width = this.el.clientWidth;
    this.el.empty();
    this.el.removeClass('is-hovered');
    if (!this.data || !this.width) return;
    const { positions, path, current, results, unit } = this.data;
    const right = this.width - PADDING.right;
    const bottom = HEIGHT - PADDING.bottom;
    const lastPly = positions.reduce((max, { ply }) => Math.max(max, ply), MIN_PLIES);
    const x = ({ ply }: { ply: number }) => PADDING.left + (ply / lastPly) * (right - PADDING.left);
    const y = (place: number) => PADDING.top + (1 - place) * (bottom - PADDING.top);
    const height = (position: RecordPosition) => {
      const evaluation = evaluationOf(position, results);
      return evaluation ? y(evalPosition(evaluation.score, unit)) : null;
    };

    // The panel tells the same in words. A label would not work: Obsidian shows it as a tooltip, which fails for SVG elements.
    const svg = this.el.createSvg('svg', { attr: { width: this.width, height: HEIGHT, 'aria-hidden': 'true' } });
    const verticalLine = (cls: string, at: number) => (
      svg.createSvg('line', { cls, attr: { x1: at, x2: at, y1: PADDING.top, y2: bottom } })
    );
    const dot = (cls: string[], position: RecordPosition, r: number) => {
      const cy = height(position);
      if (cy !== null) svg.createSvg('circle', { cls, attr: { cx: x(position), cy, r } });
    };
    const curve = (cls: string, line: RecordPosition[]) => {
      let d = '';
      let isDrawing = false;
      for (const position of line) {
        const top = height(position);
        if (top !== null) d += `${isDrawing ? 'L' : 'M'}${x(position).toFixed(1)} ${top.toFixed(1)}`;
        isDrawing = top !== null;
      }
      svg.createSvg('path', { cls, attr: { d } });
    };

    for (const [place, label] of SCALE[unit]) {
      svg.createSvg('line', { cls: place === 0.5 ? 'graph-axis' : 'graph-grid', attr: { x1: PADDING.left, x2: right, y1: y(place), y2: y(place) } });
      svg.createSvg('text', { cls: 'graph-tick', attr: { x: PADDING.left - 6, y: y(place) + 4, 'text-anchor': 'end' } }).textContent = label;
    }
    for (let ply = 0; ply <= lastPly; ply += TICK_INTERVAL) {
      svg.createSvg('text', { cls: 'graph-tick', attr: { x: x({ ply }), y: HEIGHT - 5, 'text-anchor': 'middle' } }).textContent = String(ply);
    }
    verticalLine('graph-current-line', x(current));
    for (const branch of listBranches(positions, path)) curve('graph-branch', branch);
    curve('graph-main', path);

    const badMoves = new Map<RecordPosition, string>();
    for (const position of path) {
      const judgement = judgePosition(position, results)?.judgement;
      if (judgement === 'mistake' || judgement === 'blunder') badMoves.set(position, judgement);
    }
    for (const position of positions) {
      if (position.children.length < 2) continue;
      // Where another dot covers it, a fork shows as a ring around that dot.
      dot(['graph-dot', 'is-fork'], position, position === current || badMoves.has(position) ? 8.5 : 4);
    }
    badMoves.forEach((judgement, position) => dot(['graph-dot', `is-${judgement}`], position, judgement === 'blunder' ? 5 : 4));
    const crosshair = verticalLine('graph-crosshair', 0);
    dot(['graph-current-dot'], current, 5);

    const tooltip = this.el.createDiv({ cls: 'graph-tooltip' });
    const positionAt = (event: MouseEvent) => {
      const offset = event.clientX - svg.getBoundingClientRect().left - PADDING.left;
      const ply = Math.round((offset / (right - PADDING.left)) * lastPly);
      return path[Math.max(0, Math.min(path.length - 1, ply))];
    };
    svg.addEventListener('click', (event) => this.options.goTo(positionAt(event)));
    svg.addEventListener('pointerleave', () => this.el.removeClass('is-hovered'));
    svg.addEventListener('pointermove', (event) => {
      const position = positionAt(event);
      const at = x(position);
      crosshair.setAttribute('x1', String(at));
      crosshair.setAttribute('x2', String(at));
      tooltip.empty();
      for (const text of this.options.describe(position)) tooltip.createDiv({ text });
      this.el.addClass('is-hovered');
      const margin = tooltip.offsetWidth / 2;
      tooltip.style.left = `${Math.max(margin, Math.min(this.width - margin, at))}px`;
    });
  }
}
