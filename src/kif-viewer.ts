import { CommentPanel } from './comments/comment-panel';
import { formatMovePath } from './links/move-link';
import type { BoardWidthMode, ControlButtonLabelMode } from './settings';
import { BOARD_SIZE, isPromotedKind } from './shogi/board';
import { JP_NUM_FULL, JP_NUM_KANJI } from './shogi/notation';
import { parseSource } from './shogi/parse-source';
import { applyMove, clonePosition, enumerateLines, gatherMoves, locateMove, sideOfMove, startPosition } from './shogi/replay';
import type {
  Move, MoveRef, ParsedMove, PieceKind, Position, Side, SourceFormat, Square, VariationLine,
} from './shogi/types';

// --- Types & helpers ---
export interface RenderChildLike {
  registerInterval(id: number): void;
  register(cleanup: () => void): void;
  registerDomEvent(
    element: EventTarget,
    event: string,
    handler: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
}

export interface RenderKifOptions {
  createRenderChild?: (container: HTMLElement) => RenderChildLike;
  controlButtonLabelMode?: ControlButtonLabelMode;
  boardWidthMode?: BoardWidthMode;
  boardWrapperWidth?: number;
  sourceFormat?: SourceFormat;
  /** Adds a button that passes the displayed position to this callback. */
  onSearchPosition?: (position: Position) => void;
  /** Lets the user edit comments. Reports whether the comment was saved. */
  onSaveComment?: (ref: MoveRef, comment: string) => Promise<boolean>;
  /** Adds a button that passes the displayed move, written as in links, to this callback. */
  onCopyLink?: (movePath: string) => void;
  /** Turns [[wikilinks]] in comments into links. */
  onOpenLink?: (linktext: string, event: MouseEvent) => void;
  isLinkResolved?: (linktext: string) => boolean;
  /** Runs when the comment editor gets the focus. The returned function runs when it loses the focus. */
  suspendHotkeys?: () => () => void;
}

/** Lets code outside the viewer move it to another position. */
export interface KifViewerHandle {
  container: HTMLElement;
  goTo(ref: MoveRef): void;
  currentRef(): MoveRef;
}

export interface MoveJumpRef {
  line: VariationLine;
  moveIndex: number;
  moveNumber: number;
}

export interface MoveNode {
  id: string;
  label: string;
  ply: number;
  parentId: string | null;
  childIds: string[];
  jumpRef: MoveJumpRef;
}

export interface MoveTree {
  rootId: string;
  nodes: Record<string, MoveNode>;
}

type ControlButtonKind = 'first' | 'prev' | 'next' | 'last' | 'playPause' | 'search' | 'link';

function resolveControlButtonLabelMode(mode?: ControlButtonLabelMode): ControlButtonLabelMode {
  return mode === 'icon-only' ? 'icon-only' : 'text-with-icon';
}

function getControlButtonText(
  mode: ControlButtonLabelMode,
  kind: ControlButtonKind,
  isPlaying = false,
): string {
  if (mode === 'icon-only') {
    if (kind === 'playPause') return isPlaying ? '⏸' : '▶';
    switch (kind) {
      case 'first': return '⏮';
      case 'prev': return '◀';
      case 'next': return '▶';
      case 'last': return '⏭';
      case 'search': return '🔍';
      case 'link': return '🔗';
      default: return '';
    }
  }

  if (kind === 'playPause') return isPlaying ? 'Pause ⏸' : 'Autoplay ▶';
  switch (kind) {
    case 'first': return 'First ⏮';
    case 'prev': return 'Back ◀';
    case 'next': return 'Forward ▶';
    case 'last': return 'Last ⏭';
    case 'search': return 'Search position 🔍';
    case 'link': return 'Copy link 🔗';
    default: return '';
  }
}

const DEFAULT_BOARD_WRAPPER_WIDTH = 560;
const MIN_BOARD_WRAPPER_WIDTH = 360;
const MAX_BOARD_WRAPPER_WIDTH = 1400;
const BOARD_WRAPPER_MIN_MARGIN = 8;
const BOARD_WRAPPER_COLUMN_GAP = 24;
const BOARD_WITH_COORDINATES_EXTRA_WIDTH = 12;
const HAND_COLUMN_WIDTH_RATIO = 1.8;

function resolveBoardWidthMode(mode?: BoardWidthMode): BoardWidthMode {
  return mode === 'manual' ? 'manual' : 'auto';
}

function resolveBoardWrapperWidth(width?: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_BOARD_WRAPPER_WIDTH;
  }
  return Math.max(MIN_BOARD_WRAPPER_WIDTH, Math.min(MAX_BOARD_WRAPPER_WIDTH, Math.round(width as number)));
}

function calcBoardCellSize(boardWrapperWidth: number): number {
  const variableColumns = BOARD_SIZE + 2 + HAND_COLUMN_WIDTH_RATIO * 2;
  const fixedWidth = BOARD_WITH_COORDINATES_EXTRA_WIDTH + BOARD_WRAPPER_COLUMN_GAP;
  const usableWidth = Math.max(0, boardWrapperWidth - fixedWidth);
  return Math.max(20, Math.floor(usableWidth / variableColumns));
}



const BOARD_FILE_LABELS = Array.from(JP_NUM_FULL).reverse();
const BOARD_RANK_LABELS = Array.from(JP_NUM_KANJI);
const HAND_PIECE_ORDER: PieceKind[] = ['飛','角','金','銀','桂','香','歩','玉','王'];

function numToFullWidth(n: number): string {
  if (n >= 1 && n <= 9) {
    return JP_NUM_FULL[n - 1];
  }
  return n.toString();
}

function squareToText(square: { f: number; r: number }): string {
  return `${numToFullWidth(square.f)}${numToFullWidth(square.r)}`;
}

function formatMoveLabel(mv: Move): string {
  const squareText = mv.rawTo === '同' ? '同' : squareToText(mv.to);
  const kindText = mv.rawKind ?? mv.kind ?? '';
  const dropText = mv.drop ? '打' : '';
  const fromText = !mv.drop && mv.from ? `(${mv.from.f}${mv.from.r})` : '';
  return `${squareText}${kindText}${dropText}${fromText}`;
}

export function buildMoveTree(root: VariationLine): MoveTree {
  const nodes: Record<string, MoveNode> = {};
  let counter = 0;

  const createNode = (node: Omit<MoveNode, 'id'>): string => {
    const id = `move-node-${counter++}`;
    nodes[id] = { ...node, id };
    return id;
  };

  const buildLineNodes = (line: VariationLine, parentId: string): string | null => {
    const moveNodeIds = line.moves.map((mv, idx) => {
      const id = createNode({
        label: formatMoveLabel(mv),
        ply: mv.n,
        parentId: idx === 0 ? parentId : null,
        childIds: [],
        jumpRef: {
          line,
          moveIndex: idx,
          moveNumber: mv.n,
        },
      });
      return id;
    });

    for (let i = 0; i < moveNodeIds.length; i++) {
      const nodeId = moveNodeIds[i];
      if (i === 0) {
        nodes[nodeId].parentId = parentId;
      } else {
        const parentMoveId = moveNodeIds[i - 1];
        nodes[nodeId].parentId = parentMoveId;
        nodes[parentMoveId].childIds.push(nodeId);
      }
    }

    for (let i = 0; i < line.moves.length; i++) {
      const mv = line.moves[i];
      const nodeId = moveNodeIds[i];
      for (const variation of mv.variations) {
        const variationRoot = buildLineNodes(variation, nodeId);
        if (variationRoot) {
          nodes[nodeId].childIds.push(variationRoot);
        }
      }
    }

    for (const leadVariation of line.leadVariations) {
      const variationRoot = buildLineNodes(leadVariation, parentId);
      if (variationRoot) {
        nodes[parentId].childIds.push(variationRoot);
      }
    }

    return moveNodeIds[0] ?? null;
  };

  const rootId = createNode({
    label: '開始局面',
    ply: 0,
    parentId: null,
    childIds: [],
    jumpRef: {
      line: root,
      moveIndex: -1,
      moveNumber: 0,
    },
  });

  const mainRoot = buildLineNodes(root, rootId);
  if (mainRoot) {
    nodes[rootId].childIds.push(mainRoot);
  }

  return { rootId, nodes };
}

export function renderKif(
  src: string,
  el: HTMLElement,
  options?: RenderKifOptions,
): KifViewerHandle {
  const container = el.createDiv({ cls: 'shogi-kif' });
  container.tabIndex = 0;
  container.setAttr('role', 'region');
  container.setAttr('aria-label', 'Shogi KIF viewer');
  const renderChild = options?.createRenderChild ? options.createRenderChild(container) : {
    registerInterval: () => {},
    register: () => {},
    registerDomEvent: () => {},
  };
    const startMoveMatch = src.match(/^[\t ]*(?:[#;]|\/\/)?[\t ]*(?:start(?:-?move)?|開始手(?:数)?|表示開始手(?:数)?|初期表示手(?:数)?)[\t ]*(?:[:：=])[\t ]*(\d+)/im);
    const requestedInitialMove = startMoveMatch ? parseInt(startMoveMatch[1], 10) : undefined;
    const source = parseSource(src, options?.sourceFormat);
    const { header, root } = source;

    let position = startPosition(source);
    let lastFrom: Square | undefined;
    let lastTo: Square | undefined;
    let latestMove: ParsedMove | undefined;

    let currentLine: VariationLine = root;
    let currentMoveIdx = 0;
    const lineState = new WeakMap<VariationLine, number>();

    const viewerRoot = container.createDiv({ cls: 'viewer-root' });
    const boardSection = viewerRoot.createDiv({ cls: 'board-section' });
    const toolbar = boardSection.createDiv({ cls: 'toolbar' });
    const controlButtonLabelMode = resolveControlButtonLabelMode(options?.controlButtonLabelMode);
    const btnFirst = toolbar.createEl('button', {
      text: getControlButtonText(controlButtonLabelMode, 'first'),
      attr: {
        type: 'button',
        'aria-label': 'Go to the first move (home)',
        title: 'Go to the first move (home)',
      },
    });
    const btnPrev = toolbar.createEl('button', {
      text: getControlButtonText(controlButtonLabelMode, 'prev'),
      attr: {
        type: 'button',
        'aria-label': 'Step back one move (arrrow-left)',
        title: 'Step back one move (arrrow-left)',
      },
    });
    const btnNext = toolbar.createEl('button', {
      text: getControlButtonText(controlButtonLabelMode, 'next'),
      attr: {
        type: 'button',
        'aria-label': 'Step forward one move (arrow-right)',
        title: 'Step forward one move (arrow-right)',
      },
    });
    const btnLast = toolbar.createEl('button', {
      text: getControlButtonText(controlButtonLabelMode, 'last'),
      attr: {
        type: 'button',
        'aria-label': 'Go to the final move (end)',
        title: 'Go to the final move (end)',
      },
    });
    const btnPlayPause = toolbar.createEl('button', {
      text: getControlButtonText(controlButtonLabelMode, 'playPause'),
      attr: {
        type: 'button',
        'aria-label': 'Autoplay (space)',
        title: 'Autoplay (space)',
      },
    });

    const onSearchPosition = options?.onSearchPosition;
    if (onSearchPosition) {
      const btnSearch = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'search'),
        attr: {
          type: 'button',
          'aria-label': 'Search for this position',
          title: 'Search for this position',
        },
      });
      btnSearch.onclick = () => {
        stopAutoplay();
        onSearchPosition(clonePosition(position));
      };
    }

    const onCopyLink = options?.onCopyLink;
    if (onCopyLink) {
      const btnLink = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'link'),
        attr: {
          type: 'button',
          'aria-label': 'Copy a link to this move',
          title: 'Copy a link to this move, to paste into a comment',
        },
      });
      btnLink.onclick = () => onCopyLink(formatMovePath(root, locateMove(root, latestMove)));
    }

    const startMoveControls = toolbar.createDiv({ cls: 'start-move-control' });
    startMoveControls.createSpan({ cls: 'start-move-label', text: 'Jump to move:' });
    const startMoveInput = startMoveControls.createEl('input', {
      cls: 'start-move-input',
      attr: {
        type: 'number',
        min: '0',
        step: '1',
        placeholder: 'Move #',
        inputmode: 'numeric',
      },
    });
    const startMoveApply = startMoveControls.createEl('button', {
      cls: 'start-move-apply',
      text: 'Jump!',
      attr: { type: 'button' },
    });
    const startMoveFeedback = startMoveControls.createSpan({ cls: 'start-move-feedback' });


    const AUTOPLAY_INTERVAL_MS = 1500;
    let isPlaying = false;
    let autoPlayIntervalId: number | null = null;

    function updatePlayButton() {
      btnPlayPause.setText(getControlButtonText(controlButtonLabelMode, 'playPause', isPlaying));
      if (isPlaying) {
        btnPlayPause.setAttr('aria-label', 'Pause (Space)');
        btnPlayPause.setAttr('title', 'Pause (Space)');
        btnPlayPause.setAttr('aria-pressed', 'true');
      } else {
        btnPlayPause.setAttr('aria-label', 'Autoplay (Space)');
        btnPlayPause.setAttr('title', 'Autoplay (Space)');
        btnPlayPause.setAttr('aria-pressed', 'false');
      }
    }

    function stopAutoplay() {
      if (autoPlayIntervalId !== null) {
        window.clearInterval(autoPlayIntervalId);
        autoPlayIntervalId = null;
      }
      if (isPlaying) {
        isPlaying = false;
        updatePlayButton();
      }
    }

    const startAutoplay = () => {
      if (isPlaying) return;
      isPlaying = true;
      const id = window.setInterval(() => {
        if (currentMoveIdx >= currentLine.moves.length) {
          stopAutoplay();
          return;
        }
        applyCurrent(Math.min(currentLine.moves.length, currentMoveIdx + 1));
        updateVariationUI();
      }, AUTOPLAY_INTERVAL_MS);
      autoPlayIntervalId = id;
      renderChild.registerInterval(id);
      updatePlayButton();
    };

    function toggleAutoplay() {
      if (isPlaying) {
        stopAutoplay();
      } else {
        startAutoplay();
      }
    }

    const layout = boardSection.createDiv({ cls: 'board-layout' });
    const boardArea = layout.createDiv({ cls: 'board-area' });
    const boardWrapper = boardArea.createDiv({ cls: 'board-wrapper' });
    const boardWidthMode = resolveBoardWidthMode(options?.boardWidthMode);
    const manualBoardWrapperWidth = resolveBoardWrapperWidth(options?.boardWrapperWidth);

    const applyBoardWrapperWidth = () => {
      let targetWidth = manualBoardWrapperWidth;
      if (boardWidthMode === 'auto') {
        const containerRect = container.getBoundingClientRect();
        const containerWidth = container.clientWidth || containerRect.width;
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
        const basisLength = Math.min(containerWidth, viewportHeight);
        targetWidth = Math.max(
          MIN_BOARD_WRAPPER_WIDTH,
          Math.min(MAX_BOARD_WRAPPER_WIDTH, Math.floor(basisLength - BOARD_WRAPPER_MIN_MARGIN * 2)),
        );
      }
      const cellSize = calcBoardCellSize(targetWidth);
      boardWrapper.style.setProperty('--shogi-cell-size', `${cellSize}px`);
      boardWrapper.style.setProperty('--shogi-hand-column-width', `${Math.round(cellSize * HAND_COLUMN_WIDTH_RATIO)}px`);
      boardWrapper.style.setProperty('--shogi-board-wrapper-width', `${targetWidth}px`);
    };

    applyBoardWrapperWidth();

    const handOpponent = boardWrapper.createDiv({ cls: 'hands hands-opponent' });
    const boardWithCoordinates = boardWrapper.createDiv({ cls: 'board-with-coordinates' });
    const handPlayer = boardWrapper.createDiv({ cls: 'hands hands-player' });
    const handDisplays: Record<Side, HTMLElement> = { W: handOpponent, B: handPlayer };
    let boardHost: HTMLDivElement;
    const meta = boardArea.createDiv({ cls: 'meta' });

    const treeViewport = viewerRoot.createDiv({ cls: 'tree-viewport' });
    const treeInner = treeViewport.createDiv({ cls: 'tree-inner' });
    const treeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    treeSvg.setAttribute('class', 'variation-tree-svg');
    treeSvg.style.userSelect = 'none';
    treeViewport.style.userSelect = 'none';
    treeInner.appendChild(treeSvg);

    const commentsContainer = viewerRoot.createDiv({ cls: 'comments-container' });
    const onSaveComment = options?.onSaveComment;
    const commentPanel = new CommentPanel(commentsContainer, {
      save: onSaveComment && ((target, comment) => (
        onSaveComment(locateMove(root, target === root ? undefined : target as ParsedMove), comment)
      )),
      openLink: options?.onOpenLink,
      isLinkResolved: options?.isLinkResolved,
      onEditStart: stopAutoplay,
      suspendHotkeys: options?.suspendHotkeys,
      onKeyboardExit: () => container.focus({ preventScroll: true }),
    });
    renderChild.register(() => commentPanel.commit());

    let activeTree: MoveTree | null = null;
    if (boardWidthMode === 'auto') {
      const handleViewportResize = () => {
        applyBoardWrapperWidth();
      };
      if (typeof ResizeObserver !== 'undefined') {
        const resizeObserver = new ResizeObserver(handleViewportResize);
        resizeObserver.observe(container);
        renderChild.register(() => resizeObserver.disconnect());
      }
      renderChild.registerDomEvent(window, 'resize', handleViewportResize);
      const visualViewport = window.visualViewport;
      if (visualViewport) {
        renderChild.registerDomEvent(visualViewport, 'resize', handleViewportResize);
        renderChild.registerDomEvent(visualViewport, 'scroll', handleViewportResize);
      }
    }

    renderChild.registerDomEvent(treeSvg, 'click', (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const nodeEl = target?.closest('[data-node-id]');
      if (!nodeEl || !activeTree) return;
      const nodeId = nodeEl.getAttribute('data-node-id');
      if (!nodeId) return;
      const node = activeTree.nodes[nodeId];
      if (!node) return;
      jumpTo(node.jumpRef.line, node.jumpRef.moveIndex);
    });

    function renderBoard() {
      const sharedTime = header['持ち時間'];

      const renderPlayerInfo = (container: HTMLElement, side: Side): boolean => {
        const name = side === 'B' ? header['先手'] ?? header['下手'] : header['後手'] ?? header['上手'];
        const timeKeys =
          side === 'B'
            ? ['先手持ち時間', '先手持時間']
            : ['後手持ち時間', '後手持時間'];
        let time: string | undefined;
        for (const key of timeKeys) {
          const value = header[key];
          if (value) {
            time = value;
            break;
          }
        }
        if (!time && side === 'B' && sharedTime) {
          time = sharedTime;
        }
        if (name) {
          container.createSpan({ cls: 'player-name', text: name });
        }
        if (time) {
          container.createSpan({ cls: 'player-time', text: time });
        }
        return container.childElementCount > 0;
      };

      const addFileLabels = (container: HTMLElement) => {
        for (const label of BOARD_FILE_LABELS) {
          container.createSpan({ cls: 'board-coordinate board-coordinate-file', text: label });
        }
      };

      const addRankLabels = (container: HTMLElement) => {
        for (const label of BOARD_RANK_LABELS) {
          container.createSpan({ cls: 'board-coordinate board-coordinate-rank', text: label });
        }
      };

      boardWithCoordinates.empty();

      const goteInfo = boardWithCoordinates.createDiv({ cls: 'player-info player-info-opponent' });
      if (!renderPlayerInfo(goteInfo, 'W')) {
        goteInfo.remove();
      }

      const filesTop = boardWithCoordinates.createDiv({ cls: 'board-files board-files-top' });
      addFileLabels(filesTop);

      const middle = boardWithCoordinates.createDiv({ cls: 'board-middle' });
      const ranksLeft = middle.createDiv({ cls: 'board-ranks board-ranks-left' });
      addRankLabels(ranksLeft);

      boardHost = middle.createDiv({ cls: 'board' });

      const ranksRight = middle.createDiv({ cls: 'board-ranks board-ranks-right' });
      addRankLabels(ranksRight);

      const filesBottom = boardWithCoordinates.createDiv({ cls: 'board-files board-files-bottom' });
      addFileLabels(filesBottom);

      const senteInfo = boardWithCoordinates.createDiv({ cls: 'player-info player-info-player' });
      if (!renderPlayerInfo(senteInfo, 'B')) {
        senteInfo.remove();
      }

      for (let r = 1; r <= 9; r++) {
        for (let f = 9; f >= 1; f--) {
          const cell = boardHost.createDiv({ cls: 'cell' });
          const piece = position.board[r - 1][f - 1];
          if (piece) {
            const pieceEl = cell.createSpan({ cls: 'piece', text: piece.kind });
            if (piece.side === 'W') {
              pieceEl.addClass('piece-opponent');
            } else {
              pieceEl.addClass('piece-player');
            }
            if (isPromotedKind(piece.kind)) {
              pieceEl.addClass('piece-promoted');
            }
          }
          if (lastTo && lastTo.f === f && lastTo.r === r) cell.addClass('highlight-to');
          if (lastFrom && lastFrom.f === f && lastFrom.r === r) cell.addClass('highlight-from');
        }
      }
    }

    function renderHands() {
      const sides: Side[] = ['W', 'B'];
      for (const side of sides) {
        const div = handDisplays[side];
        div.empty();
        const pieces = position.hands[side];
        if (!pieces.length) {
          const empty = div.createSpan({ cls: 'hands-empty', text: 'なし' });
          if (side === 'W') empty.addClass('hand-piece-opponent');
          continue;
        }
        const counts = new Map<PieceKind, number>();
        for (const k of pieces) {
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
        for (const kind of HAND_PIECE_ORDER) {
          const cnt = counts.get(kind);
          if (!cnt) continue;
          const span = div.createSpan({
            cls: 'hand-piece',
            text: cnt > 1 ? `${kind}${cnt}` : kind,
          });
          if (side === 'W') span.addClass('hand-piece-opponent');
          counts.delete(kind);
        }
        for (const [kind, cnt] of counts) {
          const span = div.createSpan({
            cls: 'hand-piece',
            text: cnt > 1 ? `${kind}${cnt}` : kind,
          });
          if (side === 'W') span.addClass('hand-piece-opponent');
        }
      }
    }

    function updateMeta() {
      const info = [
        header['棋戦'] ? `棋戦: ${header['棋戦']}` : undefined,
        header['戦型'] ? `戦型: ${header['戦型']}` : undefined,
        latestMove?.timestamp ? `消費時間: ${latestMove.timestamp}` : undefined,
      ]
        .filter(Boolean)
        .join(' / ');
      meta.setText(info);
    }

    function jumpTo(line: VariationLine, moveIndex: number) {
      stopAutoplay();
      lineState.set(currentLine, currentMoveIdx);
      currentLine = line;
      const targetCount = Math.max(0, Math.min(moveIndex + 1, currentLine.moves.length));
      applyCurrent(targetCount);
      updateVariationUI();
    }

    function findMoveByNumber(
      line: VariationLine,
      moveNumber: number,
    ): { line: VariationLine; moveIndex: number } | null {
      const idx = line.moves.findIndex((mv) => mv.n === moveNumber);
      if (idx >= 0) {
        return { line, moveIndex: idx };
      }
      for (const mv of line.moves) {
        for (const variation of mv.variations) {
          const found = findMoveByNumber(variation, moveNumber);
          if (found) {
            return found;
          }
        }
      }
      for (const variation of line.leadVariations) {
        const found = findMoveByNumber(variation, moveNumber);
        if (found) {
          return found;
        }
      }
      return null;
    }

    function goToMoveNumber(moveNumber: number): boolean {
      if (!Number.isFinite(moveNumber) || moveNumber < 0) {
        return false;
      }
      stopAutoplay();
      if (moveNumber === 0) {
        applyCurrent(0);
        updateVariationUI();
        return true;
      }
      const found = findMoveByNumber(root, moveNumber);
      if (!found) {
        return false;
      }
      if (found.line === currentLine) {
        const target = Math.max(0, Math.min(found.moveIndex + 1, currentLine.moves.length));
        applyCurrent(target);
        updateVariationUI();
      } else {
        jumpTo(found.line, found.moveIndex);
      }
      return true;
    }

    function hasAnyMoves(line: VariationLine): boolean {
      if (line.moves.length > 0) {
        return true;
      }
      for (const lead of line.leadVariations) {
        if (hasAnyMoves(lead)) {
          return true;
        }
      }
      return false;
    }

    function renderMoveTree() {
      while (treeSvg.firstChild) {
        treeSvg.removeChild(treeSvg.firstChild);
      }

      if (!hasAnyMoves(root)) {
        const width = 260;
        const height = 80;
        treeSvg.setAttribute('width', String(width));
        treeSvg.setAttribute('height', String(height));
        treeInner.style.width = `${width}px`;
        treeInner.style.height = `${height}px`;
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', String(width / 2));
        text.setAttribute('y', String(height / 2));
        text.setAttribute('class', 'tree-empty');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'middle');
        text.textContent = '棋譜はありません。';
        treeSvg.appendChild(text);
        activeTree = null;
        return;
      }

      const tree = buildMoveTree(root);
      activeTree = tree;
      const executedMoves = new Set(gatherMoves(currentLine, currentMoveIdx));
      const activeLineRanges = new Map<VariationLine, number | null>();
      let pointer: VariationLine | undefined = currentLine;
      let limit: number | null = null;
      while (pointer) {
        activeLineRanges.set(pointer, limit);
        const parentLink: VariationLine['parent'] = pointer.parent;
        if (!parentLink) break;
        limit = Math.max(parentLink.anchorMoveCount - 1, -1);
        pointer = parentLink.line;
      }

      const NODE_WIDTH = 140;
      const NODE_HEIGHT = 32;
      const H_GAP = 56;
      const V_GAP = 24;
      const PADDING = 24;
      const positions: Record<string, { x: number; y: number; depth: number }> = {};
      let maxDepth = 0;

      const layoutNode = (nodeId: string, depth: number, yStart: number): number => {
        const node = tree.nodes[nodeId];
        maxDepth = Math.max(maxDepth, depth);
        positions[nodeId] = { x: depth * (NODE_WIDTH + H_GAP), y: yStart, depth };
        if (!node.childIds.length) {
          return yStart + NODE_HEIGHT + V_GAP;
        }
        const [mainChild, ...branchChildren] = node.childIds;
        let cursor = layoutNode(mainChild, depth + 1, yStart);
        for (const childId of branchChildren) {
          cursor = layoutNode(childId, depth + 1, cursor);
        }
        return Math.max(cursor, yStart + NODE_HEIGHT + V_GAP);
      };

      const layoutEnd = layoutNode(tree.rootId, 0, 0);

      const totalHeight = Math.max(layoutEnd - V_GAP, NODE_HEIGHT);
      const totalWidth = maxDepth * (NODE_WIDTH + H_GAP) + NODE_WIDTH;
      const svgWidth = totalWidth + PADDING * 2;
      const svgHeight = totalHeight + PADDING * 2;
      treeSvg.setAttribute('width', String(svgWidth));
      treeSvg.setAttribute('height', String(svgHeight));
      treeInner.style.width = `${svgWidth}px`;
      treeInner.style.height = `${svgHeight}px`;

      const edgeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      edgeGroup.setAttribute('class', 'tree-edges');
      edgeGroup.setAttribute('transform', `translate(${PADDING}, ${PADDING})`);

      for (const node of Object.values(tree.nodes)) {
        if (!node.parentId) continue;
        const parentPos = positions[node.parentId];
        const childPos = positions[node.id];
        if (!parentPos || !childPos) continue;
        const startX = parentPos.x + NODE_WIDTH;
        const startY = parentPos.y + NODE_HEIGHT / 2;
        const endX = childPos.x;
        const endY = childPos.y + NODE_HEIGHT / 2;
        const midX = startX + H_GAP / 2;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute(
          'd',
          `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`,
        );
        path.setAttribute('class', 'tree-edge');
        edgeGroup.appendChild(path);
      }

      const nodeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      nodeGroup.setAttribute('class', 'tree-nodes');
      nodeGroup.setAttribute('transform', `translate(${PADDING}, ${PADDING})`);

      for (const node of Object.values(tree.nodes)) {
        const pos = positions[node.id];
        if (!pos) continue;
        const isDone =
          node.jumpRef.moveIndex >= 0 &&
          executedMoves.has(node.jumpRef.line.moves[node.jumpRef.moveIndex]);
        const isCurrent =
          latestMove !== undefined &&
          node.jumpRef.moveIndex >= 0 &&
          node.jumpRef.line.moves[node.jumpRef.moveIndex] === latestMove;
        const activeLimit = activeLineRanges.get(node.jumpRef.line);
        const isActiveLine =
          activeLimit !== undefined &&
          (node.jumpRef.moveIndex < 0 ||
            activeLimit === null ||
            node.jumpRef.moveIndex <= activeLimit);
        const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        group.setAttribute('class', 'tree-node');
        if (isDone) group.classList.add('is-done');
        if (isCurrent) group.classList.add('is-current');
        if (isActiveLine) group.classList.add('is-active-line');
        group.setAttribute('data-node-id', node.id);
        group.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);

        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('class', 'tree-node-rect');
        rect.setAttribute('width', String(NODE_WIDTH));
        rect.setAttribute('height', String(NODE_HEIGHT));
        rect.setAttribute('rx', '6');
        rect.setAttribute('ry', '6');
        group.appendChild(rect);

        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('class', 'tree-node-text');
        text.setAttribute('x', String(NODE_WIDTH / 2));
        text.setAttribute('y', String(NODE_HEIGHT / 2));
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'middle');
        const label =
          node.ply === 0
            ? '開始局面'
            : `${node.ply}${sideOfMove(node.ply, source.initialTurn) === 'B' ? '▲' : '△'}${node.label}`;
        text.textContent = label;
        group.appendChild(text);

        nodeGroup.appendChild(group);
      }

      treeSvg.appendChild(edgeGroup);
      treeSvg.appendChild(nodeGroup);

      const currentNode = Object.values(tree.nodes).find((node) => {
        if (!latestMove) return node.ply === 0 && currentMoveIdx === 0;
        return (
          node.jumpRef.moveIndex >= 0 &&
          node.jumpRef.line.moves[node.jumpRef.moveIndex] === latestMove
        );
      });
      if (currentNode) {
        const pos = positions[currentNode.id];
        if (pos) {
          const margin = 40;
          const viewLeft = treeViewport.scrollLeft;
          const viewTop = treeViewport.scrollTop;
          const viewRight = viewLeft + treeViewport.clientWidth;
          const viewBottom = viewTop + treeViewport.clientHeight;
          const nodeLeft = pos.x + PADDING;
          const nodeRight = nodeLeft + NODE_WIDTH;
          const nodeTop = pos.y + PADDING;
          const nodeBottom = nodeTop + NODE_HEIGHT;
          let targetLeft: number | null = null;
          let targetTop: number | null = null;
          if (nodeLeft - margin < viewLeft) {
            targetLeft = Math.max(nodeLeft - margin, 0);
          } else if (nodeRight + margin > viewRight) {
            const maxLeft = Math.max(treeViewport.scrollWidth - treeViewport.clientWidth, 0);
            targetLeft = Math.min(nodeRight + margin - treeViewport.clientWidth, maxLeft);
          }
          if (nodeTop - margin < viewTop) {
            targetTop = Math.max(nodeTop - margin, 0);
          } else if (nodeBottom + margin > viewBottom) {
            const maxTop = Math.max(treeViewport.scrollHeight - treeViewport.clientHeight, 0);
            targetTop = Math.min(nodeBottom + margin - treeViewport.clientHeight, maxTop);
          }
          if (targetLeft !== null || targetTop !== null) {
            treeViewport.scrollTo({
              left: targetLeft ?? treeViewport.scrollLeft,
              top: targetTop ?? treeViewport.scrollTop,
              behavior: isPlaying ? 'smooth' : 'auto',
            });
          }
        }
      }
    }

    function applyCurrent(idx: number) {
      const clamped = Math.max(0, Math.min(idx, currentLine.moves.length));
      currentMoveIdx = clamped;
      lineState.set(currentLine, currentMoveIdx);
      position = startPosition(source);
      lastFrom = undefined;
      lastTo = undefined;
      latestMove = undefined;
      for (const mv of gatherMoves(currentLine, currentMoveIdx)) {
        if (!applyMove(position, mv, source.initialTurn)) continue;
        lastFrom = mv.drop ? undefined : mv.from;
        lastTo = mv.to;
        latestMove = mv;
      }
      renderBoard();
      renderHands();
      updateMeta();
      commentPanel.show(latestMove ?? root);
      if (isPlaying && currentMoveIdx >= currentLine.moves.length) {
        stopAutoplay();
      }
    }

    function updateVariationUI() {
      renderMoveTree();
    }


    btnFirst.onclick = () => {
      stopAutoplay();
      applyCurrent(0);
      updateVariationUI();
    };
    btnPrev.onclick = () => {
      stopAutoplay();
      applyCurrent(Math.max(0, currentMoveIdx - 1));
      updateVariationUI();
    };
    btnNext.onclick = () => {
      stopAutoplay();
      applyCurrent(Math.min(currentLine.moves.length, currentMoveIdx + 1));
      updateVariationUI();
    };
    btnLast.onclick = () => {
      stopAutoplay();
      applyCurrent(currentLine.moves.length);
      updateVariationUI();
    };
    btnPlayPause.onclick = () => {
      toggleAutoplay();
    };

    function handleStartMoveApply() {
      const raw = startMoveInput.value.trim();
      if (!raw) {
        startMoveControls.removeClass('has-error');
        startMoveFeedback.setText('');
        return;
      }
      const moveNumber = parseInt(raw, 10);
      if (Number.isNaN(moveNumber)) {
        startMoveControls.addClass('has-error');
        startMoveFeedback.setText('手数は数字で入力してください。');
        return;
      }
      const success = goToMoveNumber(moveNumber);
      if (!success) {
        startMoveControls.addClass('has-error');
        startMoveFeedback.setText('指定した手が見つかりません。');
      } else {
        startMoveControls.removeClass('has-error');
        startMoveFeedback.setText('');
        startMoveInput.value = moveNumber.toString();
      }
    }

    startMoveApply.onclick = (event) => {
      event.preventDefault();
      handleStartMoveApply();
    };
    startMoveInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleStartMoveApply();
      }
    });

    renderChild.registerDomEvent(container, 'keydown', (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const rawTarget = event.target;
      const target = rawTarget instanceof HTMLElement ? rawTarget : null;
      const activeElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;

      const isEditable = (el: HTMLElement | null): boolean => {
        if (!el) return false;
        if (el.isContentEditable) return true;
        const tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      };

      if (isEditable(target) || (target && target.closest('input, textarea, select, [contenteditable="true"]'))) {
        return;
      }
      if (isEditable(activeElement) || (activeElement && activeElement.closest('input, textarea, select, [contenteditable="true"]'))) {
        return;
      }

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(Math.max(0, currentMoveIdx - 1));
          updateVariationUI();
          break;
        case 'ArrowRight':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(Math.min(currentLine.moves.length, currentMoveIdx + 1));
          updateVariationUI();
          break;
        case 'Home':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(0);
          updateVariationUI();
          break;
        case 'End':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(currentLine.moves.length);
          updateVariationUI();
          break;
        case ' ': // Space key in some browsers
        case 'Space':
        case 'Spacebar':
          event.preventDefault();
          toggleAutoplay();
          break;
        default:
          break;
      }
    });

    updatePlayButton();
    applyCurrent(0);
    updateVariationUI();
    if (requestedInitialMove !== undefined && !Number.isNaN(requestedInitialMove)) {
      startMoveInput.value = requestedInitialMove.toString();
      const success = goToMoveNumber(requestedInitialMove);
      if (!success) {
        startMoveControls.addClass('has-error');
        startMoveFeedback.setText('指定した手が見つかりません。');
      }
    }

    return {
      container,
      goTo: ({ lineIndex, moveIndex }) => {
        const line = enumerateLines(root)[lineIndex];
        if (line) jumpTo(line, moveIndex);
      },
      currentRef: () => ({ lineIndex: enumerateLines(root).indexOf(currentLine), moveIndex: currentMoveIdx - 1 }),
    };
}
