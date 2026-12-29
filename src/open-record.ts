import { App, Keymap, MarkdownView, TFile } from 'obsidian';

import type { RecordLocation, ViewerRegistry } from './search/viewer-registry';
import type { MoveRef } from './shogi/types';

function scrollToLine(view: MarkdownView, line: number): void {
  if (view.getMode() === 'preview') {
    // Unlike applyScroll, this also works while the note is still being rendered.
    view.setEphemeralState({ line });
  } else {
    // setEphemeralState would put the cursor inside the block, and live preview then shows its source.
    view.currentMode.applyScroll(line);
  }
}

/** Opens the note or file that holds a record and shows a position of it. */
export async function openRecord(
  app: App,
  viewers: ViewerRegistry,
  file: TFile,
  location: RecordLocation,
  ref: MoveRef,
  event: MouseEvent,
): Promise<void> {
  viewers.show(location, ref);
  const leaf = app.workspace.getLeaf(Keymap.isModEvent(event));
  await leaf.openFile(file, { active: true });
  if (location.line !== null && leaf.view instanceof MarkdownView) scrollToLine(leaf.view, location.line);
}
