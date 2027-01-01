import { MarkdownPostProcessorContext, MarkdownRenderChild, Platform, Plugin, TFile, requireApiVersion } from 'obsidian';

import { YaneuraOu } from './src/engine/yaneuraou';
import { AnalysisStore } from './src/evaluation/analysis';
import { SEARCH_ICON, registerIcons } from './src/icons';
import { KIF_FILE_VIEW_TYPE, KifFileView } from './src/kif-file-view';
import { RecordSource, RecordViewer } from './src/record-viewer';
import { openHit } from './src/search/open-hit';
import { SEARCH_VIEW_TYPE, SearchView } from './src/search/search-view';
import { KIF_FILE_EXTENSIONS } from './src/search/sources';
import { VaultIndexer } from './src/search/vault-indexer';
import { ViewerRegistry } from './src/search/viewer-registry';
import { DEFAULT_SETTINGS, ShogiViewSettings } from './src/settings';
import { ShogiViewSettingTab } from './src/settings-tab';
import type { Position, SourceFormat } from './src/shogi/types';

const SOURCE_FORMATS: SourceFormat[] = ['kif', 'sfen', 'bod', 'csa'];

export default class ShogiKifViewer extends Plugin {
  settings: ShogiViewSettings;
  private readonly viewers = new ViewerRegistry();
  private readonly analyses = new AnalysisStore(() => new YaneuraOu());

  override async onload(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<ShogiViewSettings> | null);
    registerIcons(this);
    this.addSettingTab(new ShogiViewSettingTab(this.app, this));
    for (const format of SOURCE_FORMATS) {
      this.registerMarkdownCodeBlockProcessor(format, (src, el, ctx) => this.renderCodeBlock(src, el, ctx, format));
    }
    this.registerKifFiles();
    this.registerSearch();
    this.register(() => this.analyses.stopAll());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** Applies the board style to the viewers that are already open. */
  updateBoardStyle(): void {
    this.viewers.setBoardStyle(this.settings.boardStyle);
  }

  private renderCodeBlock(src: string, el: HTMLElement, ctx: MarkdownPostProcessorContext, format: SourceFormat): void {
    const child = new MarkdownRenderChild(el);
    ctx.addChild(child);
    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    this.renderRecord({
      format,
      text: src,
      file: file instanceof TFile ? file : null,
      getLines: () => {
        const section = ctx.getSectionInfo(el);
        return section && { start: section.lineStart, end: section.lineEnd };
      },
    }, el, child);
  }

  private renderRecord(record: RecordSource, el: HTMLElement, child: MarkdownRenderChild): void {
    new RecordViewer(this.app, this.viewers, record, el, child, {
      boardStyle: this.settings.boardStyle,
      controlButtonLabelMode: this.settings.controlButtonLabelMode,
      boardWidthMode: this.settings.boardWidthMode,
      boardWrapperWidth: this.settings.boardWrapperWidth,
      onSearchPosition: (position) => void this.openSearch(position),
      preferences: this.settings,
      onPreferencesChange: (change) => {
        Object.assign(this.settings, change);
        this.viewers.setPreferences(change);
        void this.saveSettings();
      },
      analyses: this.analyses,
      canAnalyze: Platform.isDesktopApp && YaneuraOu.isSupported(),
      getLevel: () => this.settings.analysisLevel,
      setLevel: (analysisLevel) => {
        this.settings.analysisLevel = analysisLevel;
        void this.saveSettings();
      },
    });
  }

  private registerKifFiles(): void {
    this.registerView(KIF_FILE_VIEW_TYPE, (leaf) => new KifFileView(leaf, (text, file, el) => {
      const child = new MarkdownRenderChild(el);
      child.load();
      this.renderRecord({ format: 'kif', text, file, getLines: () => null }, el, child);
      return () => child.unload();
    }));
    try {
      this.registerExtensions(KIF_FILE_EXTENSIONS, KIF_FILE_VIEW_TYPE);
    } catch (error) {
      // Another plugin already opens these files. They can still be searched.
      console.warn('Shogi KIF Viewer: KIF files are handled by another plugin.', error);
    }
  }

  private registerSearch(): void {
    const indexer = new VaultIndexer(this.app);
    this.registerView(SEARCH_VIEW_TYPE, (leaf) => new SearchView(leaf, {
      index: indexer.index,
      refresh: (onProgress) => indexer.refresh(onProgress),
      open: (game, run, event) => void openHit(this.app, this.viewers, game, run, event),
    }));
    indexer.watch(this, () => {
      for (const leaf of this.app.workspace.getLeavesOfType(SEARCH_VIEW_TYPE)) {
        if (leaf.view instanceof SearchView) leaf.view.scheduleUpdate();
      }
    });
    this.addCommand({
      id: 'open-position-search',
      name: 'Open position search',
      icon: SEARCH_ICON,
      callback: () => void this.openSearch(),
    });
    this.addRibbonIcon(SEARCH_ICON, 'Open shogi position search', () => void this.openSearch());
  }

  private async openSearch(position?: Position): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(SEARCH_VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getRightLeaf(false);
    if (!leaf) return;
    if (!existing) await leaf.setViewState({ type: SEARCH_VIEW_TYPE, active: true });
    if (requireApiVersion('1.7.2')) {
      await workspace.revealLeaf(leaf);
    } else {
      // revealLeaf() is older, but the review of the community directory dates it to 1.7.2, when it became async.
      for (const sidebar of [workspace.leftSplit, workspace.rightSplit]) {
        if (leaf.getRoot() === sidebar) sidebar.expand();
      }
      workspace.setActiveLeaf(leaf, { focus: true });
    }
    if (position && leaf.view instanceof SearchView) leaf.view.loadPosition(position);
  }
}
