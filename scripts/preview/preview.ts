import { renderKif } from '../../src/kif-viewer';
import { PositionIndex, indexGame } from '../../src/search/position-index';
import { SearchPanel } from '../../src/search/search-panel';

type CreateElOptions = {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string>;
};

const installDomHelpers = () => {
  const applyClass = (element: HTMLElement, cls?: string | string[]) => {
    if (!cls) return;
    const classes = Array.isArray(cls) ? cls : cls.split(' ').filter(Boolean);
    if (classes.length) {
      element.classList.add(...classes);
    }
  };

  const applyOptions = (element: HTMLElement, options?: CreateElOptions) => {
    if (!options) return;
    applyClass(element, options.cls);
    if (options.text !== undefined) {
      element.textContent = options.text;
    }
    if (options.attr) {
      Object.entries(options.attr).forEach(([key, value]) => {
        element.setAttribute(key, value);
      });
    }
  };

  const proto = HTMLElement.prototype as any;

  if (!proto.createEl) {
    proto.createEl = function createEl(tag: string, options?: CreateElOptions) {
      const element = document.createElement(tag);
      applyOptions(element, options);
      this.appendChild(element);
      return element;
    };
  }

  if (!proto.createDiv) {
    proto.createDiv = function createDiv(options?: CreateElOptions) {
      return this.createEl?.('div', options) as HTMLDivElement;
    };
  }

  if (!proto.createSpan) {
    proto.createSpan = function createSpan(options?: CreateElOptions) {
      return this.createEl?.('span', options) as HTMLSpanElement;
    };
  }

  const elementProto = Element.prototype as any;
  if (!elementProto.createSvg) {
    elementProto.createSvg = function createSvg(tag: string, options?: { cls?: string | string[]; attr?: Record<string, string | number> }) {
      const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
      // Like Obsidian, this rejects a string with several class names.
      if (options?.cls) element.classList.add(...[options.cls].flat());
      Object.entries(options?.attr ?? {}).forEach(([key, value]) => {
        element.setAttribute(key, String(value));
      });
      this.appendChild(element);
      return element;
    };
  }

  if (!proto.setAttr) {
    proto.setAttr = function setAttr(key: string, value: string) {
      this.setAttribute(key, value);
    };
  }

  if (!proto.setText) {
    proto.setText = function setText(text: string) {
      this.textContent = text;
    };
  }

  if (!proto.addClass) {
    proto.addClass = function addClass(...cls: string[]) {
      this.classList.add(...cls);
    };
  }

  if (!proto.removeClass) {
    proto.removeClass = function removeClass(...cls: string[]) {
      this.classList.remove(...cls);
    };
  }

  if (!proto.toggleClass) {
    proto.toggleClass = function toggleClass(cls: string, force?: boolean) {
      if (force === undefined) {
        this.classList.toggle(cls);
        return;
      }
      this.classList.toggle(cls, force);
    };
  }

  if (!proto.empty) {
    proto.empty = function empty() {
      while (this.firstChild) {
        this.removeChild(this.firstChild);
      }
    };
  }
};

const mockApp = {
  vault: {},
  workspace: {},
};

installDomHelpers();

const root = document.getElementById('shogi-preview-root');
const searchRoot = document.getElementById('shogi-preview-search');
if (!root || !searchRoot) {
  throw new Error('Preview root element not found.');
}

const sampleKif = `# ----  ぴよ将棋 棋譜ファイル  ----
棋戦：ぴよ将棋
戦型：△ツノ銀雁木
開始日時：2025/09/20 17:38:04
終了日時：2025/09/20 17:54:54
手合割：平手
先手：プレイヤー
後手：プレイヤー
手数----指手---------消費時間--
**解析 0  時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 43 読み筋 ▲７六歩(77)
   1 ７六歩(77)        ( 0:12/00:00:12)
**解析 0 ○ 時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 38 読み筋 △８四歩(83)
   2 ３四歩(33)        ( 0:05/00:00:05)
**解析 0  時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 61 読み筋 ▲２六歩(27)
   3 ６六歩(67)        ( 0:01/00:00:13)
**解析 0  時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 -510 読み筋 △８四歩(83)
*角道ふさぐ。[[矢倉の組み方]]と[[対局ノート#var38/move42|この局面]]も参照

変化：3手
   3 ２六歩(27)        ( 0:02/00:00:14)
**解析 0 ○ 時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 55 読み筋 △８四歩(83)
   4 ８八角成(22)       ( 0:05/00:00:10)
**解析 0  時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 90 読み筋 ▲同　銀(79)
   5 同　銀(79)        ( 0:01/00:00:15)
`;

try {
  const index = new PositionIndex();
  index.set('sample.md', [indexGame({ path: 'sample.md', blockIndex: 0 }, sampleKif, 'kif')]);
  const panel = new SearchPanel(searchRoot, {
    index,
    refresh: async () => {},
    open: (_game, run) => viewer.goTo(run),
  });
  const viewer = renderKif(sampleKif, root, {
    boardStyle: new URLSearchParams(location.search).get('board') === 'realistic' ? 'realistic' : 'simple',
    onSearchPosition: (position) => panel.loadPosition(position),
    onSaveComment: async (ref, comment) => {
      console.log('Save comment', ref, comment);
      return true;
    },
    onEvaluationMenu: () => console.log('Evaluation menu'),
    canSaveEvaluations: true,
    onCopyLink: (movePath) => console.log('Copy link', movePath),
    onOpenLink: (linktext) => console.log('Open link', linktext),
    isLinkResolved: (linktext) => linktext.startsWith('対局ノート'),
  });
  (window as typeof window & { app?: typeof mockApp }).app = mockApp;
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  root.textContent = `Preview failed: ${message}`;
}
