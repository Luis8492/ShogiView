import type { Position } from '../shogi/types';
import type { PositionIndex } from './position-index';
import { isEmptyQuery } from './query';
import { QueryEditor } from './query-editor';
import { OpenHit, SearchResults } from './search-results';

export interface SearchPanelDeps {
  index: PositionIndex;
  /** Brings the index up to date with the vault. */
  refresh(onProgress: (done: number, total: number) => void): Promise<void>;
  open: OpenHit;
}

/** Ties the query editor to the results. Has no Obsidian dependency, so the preview page can show it too. */
export class SearchPanel {
  private readonly editor: QueryEditor;
  private readonly results: SearchResults;
  private latestRun = 0;

  constructor(container: HTMLElement, private readonly deps: SearchPanelDeps) {
    const root = container.createDiv({ cls: 'shogi-search' });
    const editorEl = root.createDiv({ cls: 'shogi-search-editor' });
    this.results = new SearchResults(root, deps.open);
    this.editor = new QueryEditor(editorEl, () => void this.update());
    void this.update();
  }

  loadPosition(position: Position): void {
    this.editor.loadPosition(position);
  }

  /** Runs the current query again, after picking up any changes in the vault. */
  async update(): Promise<void> {
    const run = ++this.latestRun;
    const query = this.editor.getQuery();
    if (isEmptyQuery(query)) {
      this.results.showMessage('Set at least one square to search.');
      return;
    }
    await this.deps.refresh((done, total) => {
      if (run === this.latestRun) this.results.showProgress(`Reading notes: ${done} / ${total}`);
    });
    if (run === this.latestRun) this.results.show(this.deps.index.search(query));
  }
}
