import { demoteKind, isPromotedKind } from '../shogi/board';
import { JP_NUM_KANJI } from '../shogi/notation';
import type { PlayedMove } from '../shogi/replay';
import type { Piece, PieceKind, Position, Side, Square } from '../shogi/types';
import { countHand } from './board-view';
import type { BoardView, PlayerInfo } from './board-view';
import { PIECE_GLYPHS } from './piece-glyphs';
import { playMotion } from './piece-motion';

// Sizes in SVG units. All shapes and sizes are those of ShogiBoard.
const CELL_WIDTH = 100;
const CELL_HEIGHT = 108;
const TOP = 34;
const LEFT = 26;
const RIGHT = 36;
const BOTTOM = 16;
const GRID_WIDTH = CELL_WIDTH * 9;
const GRID_HEIGHT = CELL_HEIGHT * 9;
const WIDTH = LEFT + GRID_WIDTH + RIGHT;
const HEIGHT = TOP + GRID_HEIGHT + BOTTOM;
const PIECE_PATH = 'M0-46L31-35L42 43L-42 43L-31-35Z';

/** Scale of each piece and of the character on it. As with real pieces, pawns are small and kings are large. */
const PIECE_SCALES: Partial<Record<PieceKind, { piece: number; glyph: number }>> = {
  玉: { piece: 1.05, glyph: 0.56 },
  王: { piece: 1.05, glyph: 0.56 },
  飛: { piece: 1.03, glyph: 0.55 },
  角: { piece: 1.03, glyph: 0.568 },
  金: { piece: 0.98, glyph: 0.545 },
  銀: { piece: 0.98, glyph: 0.535 },
  桂: { piece: 0.94, glyph: 0.55 },
  香: { piece: 0.92, glyph: 0.55 },
  歩: { piece: 0.86, glyph: 0.58 },
};
const scalesOf = (kind: PieceKind) => PIECE_SCALES[demoteKind(kind)] ?? { piece: 1, glyph: 0.55 };

const SIDES: Record<Side, { mark: string; name: string }> = {
  B: { mark: '☗', name: '先手' },
  W: { mark: '☖', name: '後手' },
};

function addSvg<K extends keyof SVGElementTagNameMap>(
  parent: Element,
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  parent.appendChild(el);
  return el;
}

const centerOf = ({ f, r }: Square): [number, number] => [LEFT + CELL_WIDTH * (9.5 - f), TOP + CELL_HEIGHT * (r - 0.5)];

function drawPiece(parent: Element, { kind, side }: Piece, isUpsideDown: boolean): void {
  const scales = scalesOf(kind);
  const pose = `scale(${scales.piece})${isUpsideDown ? ' rotate(180)' : ''}`;
  // The thickness, which is at the bottom whichever way the piece points.
  addSvg(parent, 'path', { class: 'piece-edge', d: PIECE_PATH, transform: `translate(2.5 5) ${pose}` });
  const face = addSvg(parent, 'g', { transform: pose });
  addSvg(face, 'path', { class: 'piece-body', d: PIECE_PATH });
  // Records do not tell the two kings apart reliably.
  const shownKind = kind === '玉' || kind === '王' ? (side === 'W' ? '王' : '玉') : kind;
  addSvg(face, 'path', {
    class: isPromotedKind(kind) ? 'piece-glyph is-promoted' : 'piece-glyph',
    d: PIECE_GLYPHS[shownKind],
    transform: `translate(0 5) scale(${scales.glyph})`,
  });
}

/** A wooden board with shogi pieces, as in ShogiBoard. The pieces in hand are on stands above and below the board. */
export class RealisticBoard implements BoardView {
  private readonly stands: Record<Side, HTMLElement>;
  private readonly board: SVGSVGElement;
  private readonly highlights: SVGGElement;
  private readonly pieces: SVGGElement;

  constructor(wrapper: HTMLElement, players: Record<Side, PlayerInfo>) {
    const upperStand = this.renderStand(wrapper, 'W', players.W);
    // No aria-label on SVG elements: Obsidian shows it as a tooltip, which fails for anything but HTML elements.
    this.board = addSvg(wrapper, 'svg', { class: 'wooden-board', viewBox: `0 0 ${WIDTH} ${HEIGHT}`, 'aria-hidden': 'true' });
    const lowerStand = this.renderStand(wrapper, 'B', players.B);
    this.stands = { W: upperStand, B: lowerStand };

    addSvg(this.board, 'rect', { class: 'board-wood', width: WIDTH, height: HEIGHT, rx: 6 });
    this.highlights = addSvg(this.board, 'g');
    this.renderGrid();
    this.pieces = addSvg(this.board, 'g');
  }

  show(position: Position, lastMove: PlayedMove | null, isNextMove: boolean): void {
    this.highlights.replaceChildren();
    if (lastMove) this.highlight(lastMove.to, 'highlight-to');
    if (lastMove?.from) this.highlight(lastMove.from, 'highlight-from');

    this.pieces.replaceChildren();
    position.board.forEach((row, rankIndex) => row.forEach((piece, fileIndex) => {
      const square = { f: fileIndex + 1, r: rankIndex + 1 };
      if (!piece || (lastMove?.to.f === square.f && lastMove.to.r === square.r)) return;
      drawPiece(this.placeOn(square), piece, piece.side === 'W');
    }));
    // Last, so that it passes over the other pieces.
    if (lastMove) this.renderMovedPiece(position, lastMove, isNextMove);

    this.renderHand(position, 'W');
    this.renderHand(position, 'B');
  }

  private renderGrid(): void {
    let lines = '';
    for (let i = 0; i <= 9; i++) {
      lines += `M${LEFT + CELL_WIDTH * i} ${TOP}v${GRID_HEIGHT}M${LEFT} ${TOP + CELL_HEIGHT * i}h${GRID_WIDTH}`;
    }
    addSvg(this.board, 'path', { class: 'board-grid', d: lines });
    addSvg(this.board, 'rect', { class: 'board-frame', x: LEFT, y: TOP, width: GRID_WIDTH, height: GRID_HEIGHT });
    for (const column of [3, 6]) {
      for (const row of [3, 6]) {
        addSvg(this.board, 'circle', {
          class: 'board-star', cx: LEFT + CELL_WIDTH * column, cy: TOP + CELL_HEIGHT * row, r: 6,
        });
      }
    }
    for (let i = 0; i < 9; i++) {
      const file = addSvg(this.board, 'text', { class: 'board-label', x: LEFT + CELL_WIDTH * (i + 0.5), y: TOP - 8 });
      file.textContent = String(9 - i);
      const rank = addSvg(this.board, 'text', {
        class: 'board-label', x: LEFT + GRID_WIDTH + 17, y: TOP + CELL_HEIGHT * (i + 0.5) + 10,
      });
      rank.textContent = JP_NUM_KANJI[i];
    }
  }

  private highlight(square: Square, cls: string): void {
    const [x, y] = centerOf(square);
    addSvg(this.highlights, 'rect', {
      class: cls, x: x - CELL_WIDTH / 2, y: y - CELL_HEIGHT / 2, width: CELL_WIDTH, height: CELL_HEIGHT,
    });
  }

  private placeOn(square: Square): SVGGElement {
    return addSvg(this.pieces, 'g', { transform: `translate(${centerOf(square).join(' ')})` });
  }

  private renderMovedPiece({ board }: Position, move: PlayedMove, isNextMove: boolean): void {
    const { to, from, kindBefore, captured } = move;
    const piece = board[to.r - 1][to.f - 1];
    if (!piece) return;
    const place = this.placeOn(to);
    const isUpsideDown = piece.side === 'W';
    if (!isNextMove || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawPiece(place, piece, isUpsideDown);
      return;
    }

    const untilLanding: Element[] = [];
    const addUntilLanding = (parent: Element, shown: Piece) => {
      const group = addSvg(parent, 'g', { class: 'until-landing' });
      drawPiece(group, shown, shown.side === 'W');
      untilLanding.push(group);
    };
    if (captured) addUntilLanding(place, captured);
    const carrier = addSvg(place, 'g');
    const shadowSize = addSvg(carrier, 'g', { transform: `scale(${scalesOf(piece.kind).piece})` });
    const shadow = addSvg(shadowSize, 'path', { class: 'piece-shadow', d: PIECE_PATH });
    const moved = addSvg(carrier, 'g');
    drawPiece(moved, piece, isUpsideDown);
    if (kindBefore && kindBefore !== piece.kind) addUntilLanding(moved, { side: piece.side, kind: kindBefore });

    const [x, y] = centerOf(to);
    const [fromX, fromY] = from ? centerOf(from) : [x, y];
    playMotion({ carrier, piece: moved, shadow, untilLanding }, from ? [x - fromX, y - fromY] : null);
  }

  /** Returns the element that holds the pieces in hand. */
  private renderStand(wrapper: HTMLElement, side: Side, { name, time }: PlayerInfo): HTMLElement {
    const stand = wrapper.createDiv({ cls: 'piece-stand' });
    stand.createSpan({ text: SIDES[side].mark });
    const player = stand.createDiv({ cls: 'piece-stand-player' });
    const shownName = name || SIDES[side].name;
    player.createDiv({ cls: 'piece-stand-name', text: shownName, attr: { title: shownName } });
    if (time) player.createDiv({ cls: 'piece-stand-time', text: time });
    return stand.createDiv({ cls: 'piece-stand-pieces' });
  }

  private renderHand({ hands, turn }: Position, side: Side): void {
    const el = this.stands[side];
    el.parentElement?.toggleClass('is-turn', side === turn);
    el.empty();
    for (const { kind, count } of countHand(hands[side])) {
      const piece = addSvg(el, 'svg', { viewBox: '-50 -52 100 104', 'aria-hidden': 'true' });
      drawPiece(piece, { side, kind }, false);
      if (count === 1) continue;
      const label = addSvg(piece, 'text', { class: 'piece-count', x: 54, y: 53 });
      label.textContent = String(count);
    }
  }
}
