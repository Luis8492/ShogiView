import type { Commented, ParsedMove, ParsedSource, Side, VariationLine } from '../shogi/types';
import { gatherMoves } from '../shogi/replay';
import { createFoldButton } from '../fold-button';
import type { AnalysisProgress } from './analysis';
import { formatScore, winRate } from './evaluation';
import type { EvalUnit, Evaluation, Judgement } from './evaluation';
import { EvaluationGraph } from './evaluation-graph';
import { evaluationOf, isUnsaved, judgePosition, listPositions } from './record-positions';
import type { Evaluations, RecordPosition } from './record-positions';

const JUDGEMENT_LABELS: Record<Judgement, string> = {
  best: 'Best move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder',
};
const UNIT_LABELS: [EvalUnit, string][] = [['rate', 'Winning rate'], ['score', 'Evaluation']];
const SIDE_LABELS: [Side, string][] = [['B', '☗ Sente'], ['W', '☖ Gote']];

export interface EvaluationPanelOptions {
  unit: EvalUnit;
  isGraphOpen: boolean;
  onChange?: (change: { evalUnit?: EvalUnit; showGraph?: boolean }) => void;
  /** Whether new evaluations can be added to the text. */
  canSave: boolean;
  goTo: (line: VariationLine, moveIndex: number) => void;
  /** Writes a move with its number, such as `2△３四歩(33)`. */
  formatMove: (move: ParsedMove) => string;
}

function formatEvaluation(evaluation: Evaluation): string {
  return `${formatScore(evaluation)} (sente ${Math.round(winRate(evaluation.score) * 100)}%)`;
}

/** Shows the evaluations of a record. Takes up no space as long as there are none. */
export class EvaluationPanel {
  private readonly el: HTMLElement;
  private readonly currentEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  /** Missing for a single position, which has nothing to compare. */
  private readonly graph: EvaluationGraph | null = null;
  private readonly summaryEl: HTMLElement | null = null;
  private readonly unitButtons = new Map<EvalUnit, HTMLButtonElement>();
  private readonly positions: RecordPosition[];
  private readonly byTarget: Map<Commented, RecordPosition>;
  private current: RecordPosition;
  private path: RecordPosition[] = [];
  private results: Evaluations = new Map();
  private progress: AnalysisProgress | null = null;
  private unit: EvalUnit;
  private isGraphOpen: boolean;
  private readonly toggle: HTMLElement | null = null;

  constructor(container: HTMLElement, private readonly source: ParsedSource, private readonly options: EvaluationPanelOptions) {
    this.unit = options.unit;
    this.isGraphOpen = options.isGraphOpen;
    this.positions = listPositions(source);
    this.byTarget = new Map(this.positions.map((position) => [position.target, position] as const));
    this.current = this.positions[0];
    this.el = container.createDiv({ cls: 'evaluation-panel' });
    const header = this.el.createDiv({ cls: 'evaluation-header' });
    if (this.positions.length > 1) {
      this.toggle = createFoldButton(header, 'graph', () => {
        this.setGraphOpen(!this.isGraphOpen);
        options.onChange?.({ showGraph: this.isGraphOpen });
      });
    }
    this.currentEl = (this.toggle ?? header).createSpan({ cls: 'evaluation-current' });
    this.statusEl = header.createSpan({ cls: 'evaluation-status', attr: { role: 'status' } });
    if (this.positions.length < 2) return;

    const units = header.createDiv({ cls: 'evaluation-units', attr: { role: 'group', 'aria-label': 'Vertical axis' } });
    for (const [unit, text] of UNIT_LABELS) {
      const button = units.createEl('button', { text, attr: { type: 'button' } });
      button.addEventListener('click', () => {
        this.setUnit(unit);
        options.onChange?.({ evalUnit: unit });
      });
      this.unitButtons.set(unit, button);
    }
    this.graph = new EvaluationGraph(this.el, {
      goTo: ({ line, ref }) => options.goTo(line, ref.moveIndex),
      describe: (position) => this.describe(position),
    });
    this.summaryEl = this.el.createEl('table', { cls: 'evaluation-summary' });
  }

  /** Follows the viewer to a position. `line` is the line that its buttons step through. */
  show(target: Commented, line: VariationLine): void {
    this.current = this.byTarget.get(target) ?? this.positions[0];
    this.path = [this.positions[0]];
    for (const move of gatherMoves(line, line.moves.length)) {
      const position = this.byTarget.get(move);
      if (position) this.path.push(position);
    }
    this.render();
  }

  setUnit(unit: EvalUnit): void {
    this.unit = unit;
    this.render();
  }

  /** The evaluation of the current position stays visible without the graph. */
  setGraphOpen(isOpen: boolean): void {
    this.isGraphOpen = isOpen;
    this.render();
  }

  /** Shows what the engine found out in addition to the text, and how far the analysis is if one is running. */
  update(results: Evaluations, progress: AnalysisProgress | null): void {
    this.results = results;
    this.progress = progress;
    this.render();
  }

  destroy(): void {
    this.graph?.destroy();
  }

  private render(): void {
    const { results, progress } = this;
    const hasEvaluations = this.positions.some((position) => evaluationOf(position, results));
    this.el.toggleClass('is-empty', !hasEvaluations && !progress);
    if (!hasEvaluations && !progress) return;
    const evaluation = evaluationOf(this.current, results);
    this.currentEl.setText(evaluation ? formatEvaluation(evaluation) : 'Not evaluated');
    this.statusEl.setText([
      progress && (this.positions.length < 2 ? 'Analyzing…' : `Analyzing… ${progress.done}/${progress.total}`),
      this.positions.some((position) => isUnsaved(position, results)) && (this.options.canSave ? 'Not saved to the note' : 'Kept until Obsidian closes'),
    ].filter(Boolean).join(' · '));
    this.toggle?.setAttr('aria-expanded', String(this.isGraphOpen));
    this.el.toggleClass('is-folded', !this.isGraphOpen);
    if (!this.isGraphOpen) return;
    this.unitButtons.forEach((button, unit) => button.setAttr('aria-pressed', String(unit === this.unit)));
    this.graph?.show({ positions: this.positions, path: this.path, current: this.current, results, unit: this.unit });
    this.renderSummary();
  }

  private describe(position: RecordPosition): string[] {
    const { move } = position;
    const evaluation = evaluationOf(position, this.results);
    const judgement = judgePosition(position, this.results)?.judgement;
    return [
      move ? this.options.formatMove(move) : 'Start',
      evaluation ? formatEvaluation(evaluation) : 'Not evaluated',
      ...(judgement ? [JUDGEMENT_LABELS[judgement]] : []),
      ...(position.children.length > 1 ? ['Variations start here'] : []),
    ];
  }

  private renderSummary(): void {
    const table = this.summaryEl;
    if (!table) return;
    table.empty();
    const moves = this.path.map((position) => judgePosition(position, this.results));
    const head = table.createEl('thead').createEl('tr');
    head.createEl('td');
    for (const judgement of Object.keys(JUDGEMENT_LABELS) as Judgement[]) {
      const isMarked = judgement === 'mistake' || judgement === 'blunder';
      head.createEl('th', { text: JUDGEMENT_LABELS[judgement], cls: isMarked ? `is-${judgement}` : '' });
    }
    const body = table.createEl('tbody');
    for (const [side, label] of SIDE_LABELS) {
      const own = moves.filter((move) => move?.side === side);
      const count = (judgement: Judgement) => own.filter((move) => move?.judgement === judgement).length;
      const row = body.createEl('tr');
      row.createEl('th', { text: label });
      row.createEl('td', { text: own.length ? `${Math.round((count('best') / own.length) * 100)}%` : '–' });
      for (const judgement of ['inaccuracy', 'mistake', 'blunder'] as Judgement[]) row.createEl('td', { text: String(count(judgement)) });
    }
  }
}
