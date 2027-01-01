import { App, MarkdownRenderChild, Notice, Scope, TFile } from 'obsidian';

import { applyLineEdit, editComment } from './comments/edit-comment';
import type { LineEdit } from './comments/edit-comment';
import { editNote, readNote } from './comments/save-comment';
import type { AnalysisStore } from './evaluation/analysis';
import { EvaluationController } from './evaluation/evaluation-controller';
import type { EvaluationControllerOptions } from './evaluation/evaluation-controller';
import { renderKif } from './kif-viewer';
import type { KifViewerHandle, RenderKifOptions } from './kif-viewer';
import { parseMoveLink, resolveMoveLink } from './links/move-link';
import { findLinkedFile, openLink } from './links/open-link';
import { extractShogiBlocks, findBlock, isKifExtension, sourceKey } from './search/sources';
import type { LineRange, ShogiBlock } from './search/sources';
import type { ViewerRegistry } from './search/viewer-registry';
import { parseKif } from './shogi/kif';
import type { MoveRef, SourceFormat } from './shogi/types';

export interface RecordSource {
  format: SourceFormat;
  text: string;
  /** The note or KIF file with the record. The object keeps its path up to date when the file is renamed. */
  file: TFile | null;
  /** Current lines of the section with the code block, if Obsidian knows them. */
  getLines: () => LineRange | null;
}

export interface RecordViewerOptions extends RenderKifOptions, Pick<EvaluationControllerOptions, 'canAnalyze' | 'getLevel' | 'setLevel'> {
  analyses: AnalysisStore;
}

/** Shows a record and connects the viewer to the vault: links, saving comments and evaluations, jumps from elsewhere. */
export class RecordViewer {
  private key: string;
  private readonly handle: KifViewerHandle;
  private readonly evaluations: EvaluationController;

  constructor(
    private readonly app: App,
    private readonly viewers: ViewerRegistry,
    private readonly record: RecordSource,
    el: HTMLElement,
    child: MarkdownRenderChild,
    options: RecordViewerOptions,
  ) {
    const { file, format, text } = record;
    this.key = sourceKey(format, text);
    // A viewer can also be in a canvas, for example, where links to moves and saving are not supported.
    // KIF files are often Shift_JIS, which Obsidian cannot write.
    const note = file?.extension === 'md' ? file : null;
    const linkable = file && ((note && format === 'kif') || isKifExtension(file.extension)) ? file : null;
    this.handle = renderKif(text, el, {
      ...options,
      createRenderChild: () => child,
      sourceFormat: format,
      onSaveComment: note && format === 'kif' ? (ref, comment) => this.saveComment(note, ref, comment) : undefined,
      onEvaluationMenu: (event) => this.evaluations.openMenu(event),
      canSaveEvaluations: note !== null,
      onCopyLink: linkable ? (movePath) => void this.copyLink(linkable, movePath) : undefined,
      onOpenLink: (linktext, event) => this.openLink(linktext, event),
      isLinkResolved: (linktext) => findLinkedFile(app, linktext, this.path) !== null,
      suspendHotkeys: () => {
        // Hotkeys such as Ctrl+B would change the note behind the comment, and Ctrl+Enter would not arrive.
        const scope = new Scope();
        app.keymap.pushScope(scope);
        return () => app.keymap.popScope(scope);
      },
    });
    this.evaluations = new EvaluationController(app, this.handle, {
      ...options,
      analysis: options.analyses.get(this.handle.source),
      editBlock: note ? (plan) => this.editBlock(note, plan) : undefined,
    });
    child.register(this.evaluations.connect());
    child.register(viewers.add(this.handle, () => ({ path: this.path, key: this.key, lines: record.getLines() })));
  }

  private get path(): string {
    return this.record.file?.path ?? '';
  }

  private openLink(linktext: string, event: MouseEvent): void {
    // Without a note and a game number, the link is about this very record.
    const link = linktext.startsWith('#') ? parseMoveLink(linktext) : null;
    if (link?.gameNumber !== null) {
      void openLink(this.app, this.viewers, linktext, this.path, event);
      return;
    }
    const ref = resolveMoveLink(parseKif(this.record.text).root, link);
    if (ref) this.handle.goTo(ref);
    else new Notice(`Move not found: ${linktext.slice(1)}`);
  }

  private saveComment(file: TFile, ref: MoveRef, comment: string): Promise<boolean> {
    return this.editBlock(file, (markdown, block) => editComment(markdown, block, ref, comment));
  }

  /** Changes this record in the note. Tells the user if that fails, and returns whether it worked. */
  private async editBlock(file: TFile, planBlock: (markdown: string, block: ShogiBlock) => LineEdit | null): Promise<boolean> {
    const previousKey = this.key;
    const plan = (markdown: string): LineEdit | null => {
      const block = findBlock(extractShogiBlocks(markdown), this.key, this.record.getLines());
      const edit = block && planBlock(markdown, block);
      if (!block || !edit) return null;
      const updated = extractShogiBlocks(applyLineEdit(markdown, edit)).find(({ line }) => line === block.line);
      if (!updated) return null;
      // Before the text changes, because Obsidian then replaces this viewer with a new one.
      this.key = sourceKey(updated.format, updated.text);
      this.viewers.handOver(this.handle, { path: file.path, key: this.key, line: block.line });
      return edit;
    };
    try {
      if (await editNote(this.app, file, plan)) return true;
      new Notice('Could not save: this record was not found in the note, or the note has several identical ones.');
    } catch (error) {
      console.error(`Shogi KIF Viewer: could not change ${file.path}`, error);
      new Notice('Could not save to the note.');
    }
    this.key = previousKey;
    return false;
  }

  private async copyLink(file: TFile, movePath: string): Promise<void> {
    let game = '';
    if (file.extension === 'md') {
      const blocks = extractShogiBlocks(await readNote(this.app, file));
      const block = findBlock(blocks, this.key, this.record.getLines());
      if (!block) {
        new Notice('Could not copy the link: this record was not found in the note, or the note has several identical ones.');
        return;
      }
      const gameNumber = blocks.filter(({ format }) => format === 'kif').indexOf(block) + 1;
      if (gameNumber > 1) game = `KIF${gameNumber}/`;
    }
    const link = `[[${this.app.metadataCache.fileToLinktext(file, '', true)}#${game}${movePath}]]`;
    try {
      await activeWindow.navigator.clipboard.writeText(link);
      new Notice(`Copied ${link}`);
    } catch (error) {
      console.error('Shogi KIF Viewer: could not write to the clipboard', error);
      new Notice('Could not copy the link.');
    }
  }
}
