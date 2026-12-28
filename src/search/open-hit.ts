import { App, Keymap, MarkdownView, Notice, TFile } from 'obsidian';

import type { HitRun, IndexedGame } from './position-index';
import { decodeKifFile, extractShogiBlocks, sourceKey } from './sources';
import type { ViewerLocation, ViewerRegistry } from './viewer-registry';

async function locateGame(app: App, file: TFile, game: IndexedGame): Promise<ViewerLocation | null> {
  if (game.blockIndex === null) {
    return { path: file.path, key: sourceKey('kif', decodeKifFile(await app.vault.readBinary(file))), line: null };
  }
  const block = extractShogiBlocks(await app.vault.cachedRead(file))[game.blockIndex];
  return block ? { path: file.path, key: sourceKey(block.format, block.text), line: block.line } : null;
}

function scrollToLine(view: MarkdownView, line: number): void {
  if (view.getMode() === 'preview') {
    // Unlike applyScroll, this also works while the note is still being rendered.
    view.setEphemeralState({ line });
  } else {
    // setEphemeralState would put the cursor inside the block, and live preview then shows its source.
    view.currentMode.applyScroll(line);
  }
}

/** Opens the note or file a match comes from and shows the first position of the run. */
export async function openHit(
  app: App,
  viewers: ViewerRegistry,
  game: IndexedGame,
  run: HitRun,
  event: MouseEvent,
): Promise<void> {
  const file = app.vault.getAbstractFileByPath(game.path);
  const target = file instanceof TFile ? await locateGame(app, file, game) : null;
  if (!(file instanceof TFile) || !target) {
    new Notice('This record is no longer in the vault.');
    return;
  }
  viewers.show(target, { lineIndex: run.lineIndex, moveIndex: run.moveIndex });
  const leaf = app.workspace.getLeaf(Keymap.isModEvent(event));
  await leaf.openFile(file, { active: true });
  if (target.line !== null && leaf.view instanceof MarkdownView) scrollToLine(leaf.view, target.line);
}
