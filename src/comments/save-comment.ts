import { App, Editor, MarkdownView, TFile } from 'obsidian';

import { applyLineEdit } from './edit-comment';
import type { LineEdit } from './edit-comment';

/** Finds the editor of a note that is open in live preview or source mode. */
function findEditor(app: App, file: TFile): Editor | null {
  for (const { view } of app.workspace.getLeavesOfType('markdown')) {
    if (view instanceof MarkdownView && view.file?.path === file.path && view.getMode() === 'source') return view.editor;
  }
  return null;
}

/** Reads a note, including changes in an open editor that are not saved yet. */
export async function readNote(app: App, file: TFile): Promise<string> {
  return findEditor(app, file)?.getValue() ?? app.vault.cachedRead(file);
}

/**
 * Changes some lines of a note. An open editor is changed directly, which keeps the cursor and lets
 * the user undo. Returns false, leaving the note as is, if `plan` finds nothing to change.
 */
export async function editNote(app: App, file: TFile, plan: (markdown: string) => LineEdit | null): Promise<boolean> {
  // Live preview can remove a viewer, and so end an edit, in the middle of an update of the editor.
  // The editor refuses changes until that is over.
  await Promise.resolve();
  const editor = findEditor(app, file);
  if (editor) {
    const edit = plan(editor.getValue());
    if (!edit) return false;
    // Start from the end of the line before, because the last line of a note may have no line break.
    const endOf = (line: number) => ({ line, ch: editor.getLine(line).length });
    editor.replaceRange(edit.lines.map((line) => `\n${line}`).join(''), endOf(edit.from - 1), endOf(edit.to - 1));
    return true;
  }
  let isChanged = false;
  await app.vault.process(file, (markdown) => {
    const edit = plan(markdown);
    isChanged = edit !== null;
    return edit ? applyLineEdit(markdown, edit) : markdown;
  });
  return isChanged;
}
