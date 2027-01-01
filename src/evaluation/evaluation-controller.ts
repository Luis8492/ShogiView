import { App, Menu, Notice } from 'obsidian';

import type { LineEdit } from '../comments/edit-comment';
import type { KifViewerHandle } from '../kif-viewer';
import type { ShogiBlock } from '../search/sources';
import { ANALYSIS_LEVELS } from '../settings';
import type { AnalysisLevel } from '../settings';
import type { RecordAnalysis } from './analysis';
import { ClearEvaluationsModal } from './clear-evaluations-modal';
import { clearEvaluations, writeEvaluations } from './edit-evaluations';
import { evaluationOf, isUnsaved, listPositions } from './record-positions';
import type { RecordPosition } from './record-positions';

export interface EvaluationControllerOptions {
  analysis: RecordAnalysis;
  /** Whether the engine runs on this device. */
  canAnalyze: boolean;
  getLevel: () => AnalysisLevel;
  setLevel: (level: AnalysisLevel) => void;
  /** Changes the record in the note and reports whether that worked. Missing for records that cannot be changed. */
  editBlock?: (plan: (markdown: string, block: ShogiBlock) => LineEdit | null) => Promise<boolean>;
}

/** Connects the evaluation menu of a viewer to the analysis and to the note. */
export class EvaluationController {
  private readonly positions: RecordPosition[];

  constructor(private readonly app: App, private readonly viewer: KifViewerHandle, private readonly options: EvaluationControllerOptions) {
    this.positions = listPositions(viewer.source);
    this.updateViewer();
  }

  /** Returns the function that ends the connection. The analysis goes on without the viewer. */
  connect(): () => void {
    return this.options.analysis.subscribe(() => this.updateViewer());
  }

  openMenu(event: MouseEvent): void {
    const { analysis, canAnalyze, editBlock, getLevel, setLevel } = this.options;
    const { progress, results } = analysis;
    const evaluated = this.positions.filter((position) => evaluationOf(position, results));
    const unsaved = this.positions.filter((position) => isUnsaved(position, results));
    const menu = new Menu();
    menu.addItem((item) => {
      if (progress) {
        item.setTitle('Stop analysis').setIcon('square').onClick(() => analysis.stop());
        return;
      }
      item.setTitle(canAnalyze ? 'Start analysis' : 'Start analysis (desktop only)')
        .setIcon('play')
        .setDisabled(!canAnalyze || evaluated.length === this.positions.length)
        .onClick(() => void this.analyze());
    });
    menu.addSeparator();
    for (const level of Object.keys(ANALYSIS_LEVELS) as AnalysisLevel[]) {
      const { label, nodes } = ANALYSIS_LEVELS[level];
      menu.addItem((item) => item
        .setTitle(`${label} (${nodes / 1_000_000}M nodes per move)`)
        .setChecked(level === getLevel())
        .onClick(() => setLevel(level)));
    }
    menu.addSeparator();
    menu.addItem((item) => item
      .setTitle('Save to note')
      .setIcon('save')
      .setDisabled(!editBlock || !unsaved.length)
      .onClick(() => void this.save()));
    const isInNote = this.isInNote();
    menu.addItem((item) => item
      .setTitle('Clear evaluations…')
      .setIcon('trash-2')
      .setDisabled(!isInNote && !unsaved.length)
      .onClick(() => new ClearEvaluationsModal(this.app, {
        count: isInNote ? evaluated.length : unsaved.length,
        isInNote,
        onConfirm: () => void this.clear(),
      }).open()));

    const button = event.currentTarget as HTMLElement;
    const { left, bottom } = button.getBoundingClientRect();
    menu.showAtPosition({ x: left, y: bottom + 4 }, button.ownerDocument);
  }

  private updateViewer(): void {
    const { results, progress } = this.options.analysis;
    this.viewer.updateEvaluations(results, progress);
  }

  /** Whether there is something to remove from the note. */
  private isInNote(): boolean {
    return Boolean(this.options.editBlock) && this.positions.some(({ target }) => target.evaluationLines.length > 0);
  }

  private async analyze(): Promise<void> {
    try {
      const failures = await this.options.analysis.run(this.viewer.source, () => ANALYSIS_LEVELS[this.options.getLevel()].nodes);
      if (failures) new Notice(`Could not analyze ${failures === 1 ? 'one position' : `${failures} positions`}. Both kings must be on the board.`);
    } catch (error) {
      console.error('Shogi KIF Viewer: the analysis failed', error);
      new Notice('The analysis failed.');
    }
  }

  private async save(): Promise<void> {
    const { analysis, editBlock } = this.options;
    const results = new Map(analysis.results);
    if (!await editBlock?.((markdown, block) => writeEvaluations(markdown, block, results))) return;
    // Obsidian usually replaces this viewer now, but not everywhere.
    for (const { id, target } of this.positions) {
      if (target.evaluation || !results.has(id)) continue;
      target.evaluation = results.get(id);
      // Where the lines are does not matter: changes to the note always look at its current text.
      target.evaluationLines.push(-1);
    }
    this.updateViewer();
  }

  private async clear(): Promise<void> {
    const { analysis, editBlock } = this.options;
    analysis.stop();
    if (editBlock && this.isInNote()) {
      if (!await editBlock(clearEvaluations)) return;
      for (const { target } of this.positions) {
        target.evaluation = undefined;
        target.evaluationLines = [];
      }
    }
    analysis.clear();
  }
}
