import { FileView, TFile, WorkspaceLeaf } from 'obsidian';

import { PIECE_ICON } from './icons';
import { decodeKifFile } from './search/sources';

export const KIF_FILE_VIEW_TYPE = 'shogi-kif-file';

/** Renders a record into the element and returns a function that removes it. */
export type RenderKifFile = (text: string, file: TFile, el: HTMLElement) => () => void;

/** Shows a standalone KIF file. Read-only: such files are often Shift_JIS, which Obsidian cannot write. */
export class KifFileView extends FileView {
  override icon = PIECE_ICON;
  private removeViewer: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly renderFile: RenderKifFile) {
    super(leaf);
  }

  override getViewType(): string {
    return KIF_FILE_VIEW_TYPE;
  }

  override onload(): void {
    super.onload();
    this.registerEvent(this.app.vault.on('modify', (file) => {
      if (file === this.file) void this.show(this.file);
    }));
  }

  override async onLoadFile(file: TFile): Promise<void> {
    await super.onLoadFile(file);
    await this.show(file);
  }

  override async onUnloadFile(file: TFile): Promise<void> {
    this.clear();
    await super.onUnloadFile(file);
  }

  private async show(file: TFile): Promise<void> {
    const text = decodeKifFile(await this.app.vault.readBinary(file));
    if (this.file !== file) return; // Another file was opened while this one was being read.
    this.clear();
    this.removeViewer = this.renderFile(text, file, this.contentEl);
  }

  private clear(): void {
    this.removeViewer?.();
    this.removeViewer = null;
    this.contentEl.empty();
  }
}
