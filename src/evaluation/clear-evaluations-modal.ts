import { App, Modal, Setting } from 'obsidian';

export interface ClearEvaluationsOptions {
  /** Number of positions that lose their evaluation. */
  count: number;
  isInNote: boolean;
  onConfirm: () => void;
}

/** Asks before evaluations are removed, because it can take long to compute them again. */
export class ClearEvaluationsModal extends Modal {
  constructor(app: App, private readonly options: ClearEvaluationsOptions) {
    super(app);
  }

  override onOpen(): void {
    const { count, isInNote, onConfirm } = this.options;
    this.titleEl.setText('Clear evaluations');
    const positions = count === 1 ? 'one position' : `${count} positions`;
    this.contentEl.createEl('p', {
      text: isInNote
        ? `This removes the evaluations of ${positions} from the note, including those that other apps such as ShogiGUI have added. Your comments stay.`
        : `This removes the evaluations of ${positions}. They are not saved to the note.`,
    });
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((button) => {
        button.setButtonText('Clear').onClick(() => {
          this.close();
          onConfirm();
        });
        button.buttonEl.addClass('mod-warning');
      });
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
