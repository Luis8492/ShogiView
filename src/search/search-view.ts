import { ItemView, WorkspaceLeaf, debounce } from 'obsidian';

import { SEARCH_ICON } from '../icons';
import type { Position } from '../shogi/types';
import { SearchPanel, SearchPanelDeps } from './search-panel';

export const SEARCH_VIEW_TYPE = 'shogi-position-search';

export class SearchView extends ItemView {
  override icon = SEARCH_ICON;
  private panel: SearchPanel | null = null;

  /** Repeats the search after the vault changed, once a burst of changes is over. */
  readonly scheduleUpdate = debounce(() => void this.panel?.update(), 1000, true);

  constructor(leaf: WorkspaceLeaf, private readonly deps: SearchPanelDeps) {
    super(leaf);
  }

  override getViewType(): string {
    return SEARCH_VIEW_TYPE;
  }

  override getDisplayText(): string {
    return 'Shogi position search';
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.panel = new SearchPanel(this.contentEl, this.deps);
  }

  override async onClose(): Promise<void> {
    this.scheduleUpdate.cancel();
    this.panel = null;
    this.contentEl.empty();
  }

  loadPosition(position: Position): void {
    this.panel?.loadPosition(position);
  }
}
