import { App, Notice, TFile } from 'obsidian';

import { openRecord } from '../open-record';
import type { HitRun, IndexedGame } from './position-index';
import { decodeKifFile, extractShogiBlocks, sourceKey } from './sources';
import type { RecordLocation, ViewerRegistry } from './viewer-registry';

async function locateGame(app: App, file: TFile, game: IndexedGame): Promise<RecordLocation | null> {
  if (game.blockIndex === null) {
    return { path: file.path, key: sourceKey('kif', decodeKifFile(await app.vault.readBinary(file))), line: null };
  }
  const block = extractShogiBlocks(await app.vault.cachedRead(file))[game.blockIndex];
  return block ? { path: file.path, key: sourceKey(block.format, block.text), line: block.line } : null;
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
  await openRecord(app, viewers, file, target, { lineIndex: run.lineIndex, moveIndex: run.moveIndex }, event);
}
