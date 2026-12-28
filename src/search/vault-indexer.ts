import { App, Plugin, TAbstractFile, TFile } from 'obsidian';

import { IndexedGame, PositionIndex, indexGame } from './position-index';
import { KIF_FILE_EXTENSIONS, decodeKifFile, extractShogiBlocks } from './sources';
import type { ShogiBlock } from './sources';

const FILES_PER_BATCH = 16;
const YIELD_INTERVAL_MS = 30;

function isKifFile(file: TFile): boolean {
  return KIF_FILE_EXTENSIONS.includes(file.extension.toLowerCase());
}

/** Indexes one record; text that cannot be parsed is left out of the search. */
function tryIndexGame(path: string, blockIndex: number | null, block: Pick<ShogiBlock, 'text' | 'format'>): IndexedGame[] {
  try {
    return [indexGame({ path, blockIndex }, block.text, block.format)];
  } catch {
    return [];
  }
}

/**
 * Keeps a PositionIndex in step with the vault. Nothing is read until the first search;
 * after that only files that changed are read again.
 */
export class VaultIndexer {
  readonly index = new PositionIndex();
  private readonly stalePaths = new Set<string>();
  private hasListedVault = false;
  private running: Promise<void> | null = null;

  constructor(private readonly app: App) {}

  /** Follows changes in the vault. `onChange` runs when search results may be out of date. */
  watch(plugin: Plugin, onChange: () => void): void {
    const { vault } = this.app;
    const markStale = (file: TAbstractFile, oldPath?: string) => {
      if (!this.hasListedVault) return;
      if (oldPath) this.index.delete(oldPath);
      if (!(file instanceof TFile) || !this.isRelevant(file)) return;
      this.stalePaths.add(file.path);
      onChange();
    };
    plugin.registerEvent(vault.on('create', (file) => markStale(file)));
    plugin.registerEvent(vault.on('modify', (file) => markStale(file)));
    plugin.registerEvent(vault.on('delete', (file) => markStale(file)));
    plugin.registerEvent(vault.on('rename', (file, oldPath) => markStale(file, oldPath)));
  }

  refresh(onProgress: (done: number, total: number) => void): Promise<void> {
    if (!this.running) {
      this.running = this.readStaleFiles(onProgress).finally(() => { this.running = null; });
    }
    return this.running;
  }

  private isRelevant(file: TFile): boolean {
    return file.extension === 'md' || isKifFile(file);
  }

  private async readStaleFiles(onProgress: (done: number, total: number) => void): Promise<void> {
    if (!this.hasListedVault) {
      this.hasListedVault = true;
      for (const file of this.app.vault.getFiles()) if (this.isRelevant(file)) this.stalePaths.add(file.path);
    }
    let done = 0;
    let lastYield = Date.now();
    while (this.stalePaths.size) {
      const batch = Array.from(this.stalePaths).slice(0, FILES_PER_BATCH);
      for (const path of batch) this.stalePaths.delete(path);
      await Promise.all(batch.map((path) => this.indexPath(path)));
      done += batch.length;
      if (Date.now() - lastYield > YIELD_INTERVAL_MS) {
        onProgress(done, done + this.stalePaths.size);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        lastYield = Date.now();
      }
    }
  }

  private async indexPath(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      this.index.delete(path);
      return;
    }
    try {
      if (isKifFile(file)) {
        const text = decodeKifFile(await this.app.vault.readBinary(file));
        this.index.set(path, tryIndexGame(path, null, { format: 'kif', text }));
      } else {
        const blocks = extractShogiBlocks(await this.app.vault.cachedRead(file));
        const games = blocks.map((block, blockIndex) => tryIndexGame(path, blockIndex, block));
        this.index.set(path, games.reduce((all, list) => all.concat(list), []));
      }
    } catch (error) {
      // Typically the file was removed or is not synced yet; the next change event picks it up again.
      this.index.delete(path);
      console.error(`Shogi KIF Viewer: could not read ${path}`, error);
    }
  }
}
