import type { Commented } from '../shogi/types';
import { splitComment } from './comment-links';
import { normalizeComment } from './edit-comment';

const MIN_EDITOR_ROWS = 3;

export interface CommentPanelOptions {
  /** Saves a comment and reports whether that worked. Without it, comments cannot be edited. */
  save?: (target: Commented, comment: string) => Promise<boolean>;
  /** Without it, links are shown as plain text. */
  openLink?: (linktext: string, event: MouseEvent) => void;
  isLinkResolved?: (linktext: string) => boolean;
  onEditStart?: () => void;
  /** Keeps the app from handling keys while the editor has the focus. Returns the function that ends this. */
  suspendHotkeys?: () => () => void;
  /** Runs when the keyboard was used to leave the editor. */
  onKeyboardExit?: () => void;
}

/** Shows the comment on the current position. Selecting it opens an editor in its place. */
export class CommentPanel {
  private readonly el: HTMLElement;
  private target: Commented | null = null;
  private editing: { target: Commented; textarea: HTMLTextAreaElement } | null = null;
  private resumeHotkeys: (() => void) | null = null;
  /** Text that could not be saved, so that it is not lost. */
  private readonly drafts = new WeakMap<Commented, string>();

  constructor(container: HTMLElement, private readonly options: CommentPanelOptions) {
    this.el = container.createDiv({ cls: 'meta comments' });
    if (!options.save) return;
    this.el.addClass('is-editable');
    this.el.tabIndex = 0;
    this.el.setAttr('title', 'Click to edit the comment');
    this.el.addEventListener('click', () => {
      // Leave the text alone while the user is selecting some of it to copy.
      if (this.el.ownerDocument.getSelection()?.isCollapsed !== false) this.startEditing();
    });
    this.el.addEventListener('mousedown', (event) => {
      // Selecting the space around the text area must not take the focus from it.
      if (this.editing && event.target !== this.editing.textarea) event.preventDefault();
    });
    this.el.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.target !== this.el) return;
      event.preventDefault();
      this.startEditing();
    });
  }

  show(target: Commented): void {
    this.commit();
    this.target = target;
    this.render();
  }

  /** Saves the comment being edited, if any. */
  commit(): void {
    if (!this.editing) return;
    const { target, textarea } = this.editing;
    this.endEditing();
    const previous = target.comment;
    const comment = normalizeComment(textarea.value);
    this.drafts.delete(target);
    if (comment !== normalizeComment(previous ?? '')) {
      target.comment = comment;
      void this.save(target, comment, previous);
    }
    this.render();
  }

  private async save(target: Commented, comment: string, previous?: string): Promise<void> {
    if (await this.options.save?.(target, comment)) return;
    target.comment = previous;
    this.drafts.set(target, comment);
    if (this.target !== target || this.editing) return;
    this.render();
    this.startEditing();
  }

  private cancel(): void {
    if (this.editing) this.drafts.delete(this.editing.target);
    this.endEditing();
    this.render();
  }

  private endEditing(): void {
    this.editing = null;
    this.releaseKeys();
  }

  private releaseKeys(): void {
    this.resumeHotkeys?.();
    this.resumeHotkeys = null;
  }

  private startEditing(): void {
    const { target } = this;
    if (!target || this.editing) return;
    this.options.onEditStart?.();
    this.el.empty();
    const textarea = this.el.createEl('textarea', {
      cls: 'comment-editor',
      attr: { 'aria-label': 'Comment', placeholder: 'Comment. Link to a note with [[note]] or to a move with [[note#move42]].' },
    });
    textarea.value = this.drafts.get(target) ?? target.comment ?? '';
    this.editing = { target, textarea };

    const fitRows = () => { textarea.rows = Math.max(MIN_EDITOR_ROWS, textarea.value.split('\n').length + 1); };
    fitRows();
    textarea.addEventListener('input', fitRows);
    textarea.addEventListener('click', (event) => event.stopPropagation());
    textarea.addEventListener('keydown', (event) => this.handleEditorKey(event));
    textarea.addEventListener('focus', () => {
      this.releaseKeys();
      this.resumeHotkeys = this.options.suspendHotkeys?.() ?? null;
    });
    textarea.addEventListener('blur', () => {
      this.releaseKeys();
      // When the whole window loses the focus, the text area stays the active element: keep editing.
      if (textarea.ownerDocument.activeElement !== textarea) this.commit();
    });
    this.el.createDiv({ cls: 'comment-hint', text: 'Click outside or press Ctrl/Cmd+Enter to save, Esc to cancel' });
    textarea.focus();
  }

  private handleEditorKey(event: KeyboardEvent): void {
    // In live preview the text area is inside the editor of the note, which would react to keys such as Esc.
    event.stopPropagation();
    if (event.isComposing) return; // Enter and Esc belong to the input method.
    const isSave = event.key === 'Enter' && (event.ctrlKey || event.metaKey);
    if (!isSave && event.key !== 'Escape') return;
    event.preventDefault();
    if (isSave) this.commit();
    else this.cancel();
    this.options.onKeyboardExit?.();
  }

  private render(): void {
    this.el.empty();
    const comment = this.target?.comment;
    if (comment) {
      this.renderText(this.el.createEl('pre'), comment);
    } else if (this.options.save) {
      this.el.createDiv({ cls: 'comment-placeholder', text: 'Click to add a comment' });
    }
  }

  private renderText(parent: HTMLElement, comment: string): void {
    const { openLink, isLinkResolved } = this.options;
    if (!openLink) {
      parent.setText(comment);
      return;
    }
    for (const part of splitComment(comment)) {
      if (typeof part === 'string') {
        parent.appendChild(parent.ownerDocument.createTextNode(part));
        continue;
      }
      const { linktext, label } = part;
      const link = parent.createEl('a', { cls: 'internal-link', text: label, attr: { href: linktext, 'data-href': linktext } });
      if (isLinkResolved && !isLinkResolved(linktext)) link.addClass('is-unresolved');
      const open = (event: MouseEvent) => {
        event.preventDefault();
        // Reading view opens internal links by itself, but it does not know about links to moves.
        event.stopPropagation();
        openLink(linktext, event);
      };
      link.addEventListener('click', open);
      link.addEventListener('auxclick', (event) => { if (event.button === 1) open(event); });
    }
  }
}
