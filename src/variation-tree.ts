import { createFoldButton } from './fold-button';
import { gatherMoves, sideOfMove } from './shogi/replay';
import type { Move, Side, VariationLine } from './shogi/types';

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

/** Writes a move in short, such as `22角成`. The side and the number have to be told in another way. */
export function formatShortMove({ to, rawTo, kind, rawKind, drop }: Move): string {
  return `${rawTo === '同' ? '同' : `${to.f}${to.r}`}${rawKind ?? kind ?? ''}${drop ? '打' : ''}`;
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
        label: formatShortMove(mv),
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
    label: '開始',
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

// Wide enough for the longest labels, such as 22銀不成.
const NODE_WIDTH = 58;
const NODE_HEIGHT = 28;
const H_GAP = 26;
const V_GAP = 16;
const PADDING = 14;
/** Height of the move numbers, which stay above the tree when it scrolls. */
const NUMBERS_HEIGHT = 20;
/** How much of the tree stays visible around the current move. */
const SCROLL_MARGIN = { x: NODE_WIDTH + H_GAP, y: NODE_HEIGHT + V_GAP };

interface TreeNode {
  /** Null for the starting position. */
  move: Move | null;
  x: number;
  y: number;
  box: Element;
  /** The line from the move before. Missing at the starting position. */
  edge?: Element;
}

export interface VariationTreeOptions {
  initialTurn: Side;
  isOpen: boolean;
  onToggle?: (isOpen: boolean) => void;
  goTo: (line: VariationLine, moveIndex: number) => void;
}

/** Shows all moves of a record, one column for each move number. Selecting a move goes to it. */
export class VariationTree {
  private readonly toggle: HTMLButtonElement;
  private readonly viewport: HTMLElement;
  private readonly nodes: TreeNode[] = [];
  private readonly numbers: Element[] = [];
  private current: TreeNode | null = null;

  constructor(container: HTMLElement, root: VariationLine, private readonly options: VariationTreeOptions) {
    const el = container.createDiv({ cls: 'variation-tree' });
    this.toggle = createFoldButton(el.createDiv({ cls: 'variation-tree-header' }), 'variation tree', () => {
      const isOpen = this.toggle.getAttribute('aria-expanded') !== 'true';
      this.setOpen(isOpen);
      options.onToggle?.(isOpen);
    });
    this.toggle.createSpan({ text: 'Variations' });
    this.viewport = el.createDiv({ cls: 'tree-viewport' });
    this.draw(root);
    this.setOpen(options.isOpen);
  }

  setOpen(isOpen: boolean): void {
    this.toggle.setAttr('aria-expanded', String(isOpen));
    this.viewport.toggleClass('is-folded', !isOpen);
    if (isOpen) this.scrollToCurrent(false);
  }

  /** Marks the move on the board, and the line that the buttons step through. */
  show(line: VariationLine, move: Move | undefined, isSmooth: boolean): void {
    const activeMoves = new Set<Move | null>(gatherMoves(line, line.moves.length));
    activeMoves.add(null);
    this.current = this.nodes.find((node) => node.move === (move ?? null)) ?? null;
    for (const node of this.nodes) {
      const isActive = activeMoves.has(node.move);
      node.box.classList.toggle('is-active-line', isActive);
      node.box.classList.toggle('is-current', node === this.current);
      node.edge?.classList.toggle('is-active-line', isActive);
      // On top of the lines to variations, which share a part of their way with it.
      if (isActive && node.edge) node.edge.parentNode?.appendChild(node.edge);
    }
    const column = this.current ? this.columnOf(this.current) : -1;
    this.numbers.forEach((number, idx) => number.classList.toggle('is-current', idx === column));
    this.scrollToCurrent(isSmooth);
  }

  private columnOf({ x }: TreeNode): number {
    return Math.round((x - PADDING) / (NODE_WIDTH + H_GAP));
  }

  private draw(root: VariationLine): void {
    const tree = buildMoveTree(root);
    const inner = this.viewport.createDiv({ cls: 'tree-inner' });
    const numbers = inner.createSvg('svg', { cls: 'tree-numbers' });
    const svg = inner.createSvg('svg', { cls: 'variation-tree-svg' });
    const edges = svg.createSvg('g');
    let width = 0;

    /** Draws a node and what follows it, and returns the first free height below. */
    const drawNode = (node: MoveNode, column: number, y: number, parent: TreeNode | null): number => {
      const { line, moveIndex } = node.jumpRef;
      const move = line.moves[moveIndex] ?? null;
      const x = PADDING + column * (NODE_WIDTH + H_GAP);
      width = Math.max(width, x + NODE_WIDTH + PADDING);
      if (!this.numbers[column]) {
        const number = numbers.createSvg('text', { attr: { x: x + NODE_WIDTH / 2, y: 14, 'text-anchor': 'middle' } });
        number.textContent = String(node.ply);
        this.numbers[column] = number;
      }
      const side = move ? sideOfMove(move.n, this.options.initialTurn) : null;
      const group = svg.createSvg('g', {
        cls: ['tree-node', side === null ? 'is-start' : side === 'B' ? 'is-sente' : 'is-gote'],
        attr: { transform: `translate(${x}, ${y})` },
      });
      group.createSvg('rect', { cls: 'tree-node-rect', attr: { width: NODE_WIDTH, height: NODE_HEIGHT, rx: 5, ry: 5 } });
      group.createSvg('text', {
        cls: 'tree-node-text',
        attr: { x: NODE_WIDTH / 2, y: NODE_HEIGHT / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central' },
      }).textContent = node.label;
      group.addEventListener('click', () => this.options.goTo(line, moveIndex));

      const drawn: TreeNode = { move, x, y, box: group };
      this.nodes.push(drawn);
      if (parent) {
        const middle = NODE_HEIGHT / 2;
        drawn.edge = edges.createSvg('path', {
          cls: 'tree-edge',
          attr: { d: `M ${parent.x + NODE_WIDTH} ${parent.y + middle} H ${x - H_GAP / 2} V ${y + middle} H ${x}` },
        });
      }

      let next = y;
      for (const childId of node.childIds) next = drawNode(tree.nodes[childId], column + 1, next, drawn);
      return Math.max(next, y + NODE_HEIGHT + V_GAP);
    };

    const height = drawNode(tree.nodes[tree.rootId], 0, PADDING, null) - V_GAP + PADDING;
    inner.style.width = `${width}px`;
    for (const [element, elementHeight] of [[numbers, NUMBERS_HEIGHT], [svg, height]] as const) {
      element.setAttribute('width', String(width));
      element.setAttribute('height', String(elementHeight));
    }
  }

  private scrollToCurrent(isSmooth: boolean): void {
    const { viewport, current } = this;
    if (!current || !viewport.clientWidth) return;
    const { scrollLeft, scrollTop } = viewport;
    const top = current.y - SCROLL_MARGIN.y;
    const bottom = NUMBERS_HEIGHT + current.y + NODE_HEIGHT + SCROLL_MARGIN.y - viewport.clientHeight;
    const left = current.x - SCROLL_MARGIN.x;
    const right = current.x + NODE_WIDTH + SCROLL_MARGIN.x - viewport.clientWidth;
    const target = {
      left: Math.max(0, Math.min(left, Math.max(right, scrollLeft))),
      top: Math.max(0, Math.min(top, Math.max(bottom, scrollTop))),
    };
    if (target.left === scrollLeft && target.top === scrollTop) return;
    viewport.scrollTo({ ...target, behavior: isSmooth ? 'smooth' : 'auto' });
  }
}
