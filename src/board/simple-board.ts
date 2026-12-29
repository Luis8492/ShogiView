import { isPromotedKind } from '../shogi/board';
import { JP_NUM_FULL, JP_NUM_KANJI } from '../shogi/notation';
import type { PlayedMove } from '../shogi/replay';
import type { Position, Side } from '../shogi/types';
import { countHand } from './board-view';
import type { BoardView, PlayerInfo } from './board-view';

const FILE_LABELS = Array.from(JP_NUM_FULL).reverse();
const RANK_LABELS = Array.from(JP_NUM_KANJI);

/** Pieces as plain characters in the colors of the theme, with the pieces in hand on both sides of the board. */
export class SimpleBoard implements BoardView {
  private readonly board: HTMLElement;
  private readonly hands: Record<Side, HTMLElement>;

  constructor(wrapper: HTMLElement, private readonly players: Record<Side, PlayerInfo>) {
    const handOpponent = wrapper.createDiv({ cls: 'hands hands-opponent' });
    this.board = wrapper.createDiv({ cls: 'board-with-coordinates' });
    const handPlayer = wrapper.createDiv({ cls: 'hands hands-player' });
    this.hands = { W: handOpponent, B: handPlayer };
  }

  show(position: Position, lastMove: PlayedMove | null): void {
    this.renderBoard(position, lastMove);
    this.renderHand(position, 'W');
    this.renderHand(position, 'B');
  }

  private renderBoard({ board }: Position, lastMove: PlayedMove | null): void {
    this.board.empty();
    this.renderPlayer('W');
    this.renderLabels(this.board, 'files', 'top');
    const middle = this.board.createDiv({ cls: 'board-middle' });
    this.renderLabels(middle, 'ranks', 'left');
    const grid = middle.createDiv({ cls: 'board' });
    this.renderLabels(middle, 'ranks', 'right');
    this.renderLabels(this.board, 'files', 'bottom');
    this.renderPlayer('B');

    for (let r = 1; r <= 9; r++) {
      for (let f = 9; f >= 1; f--) {
        const cell = grid.createDiv({ cls: 'cell' });
        const piece = board[r - 1][f - 1];
        if (piece) {
          const pieceEl = cell.createSpan({ cls: 'piece', text: piece.kind });
          pieceEl.addClass(piece.side === 'W' ? 'piece-opponent' : 'piece-player');
          if (isPromotedKind(piece.kind)) pieceEl.addClass('piece-promoted');
        }
        if (lastMove?.to.f === f && lastMove.to.r === r) cell.addClass('highlight-to');
        if (lastMove?.from?.f === f && lastMove.from.r === r) cell.addClass('highlight-from');
      }
    }
  }

  private renderPlayer(side: Side): void {
    const { name, time } = this.players[side];
    if (!name && !time) return;
    const info = this.board.createDiv({ cls: `player-info player-info-${side === 'W' ? 'opponent' : 'player'}` });
    if (name) info.createSpan({ cls: 'player-name', text: name });
    if (time) info.createSpan({ cls: 'player-time', text: time });
  }

  private renderLabels(parent: HTMLElement, axis: 'files' | 'ranks', edge: string): void {
    const labels = parent.createDiv({ cls: `board-${axis} board-${axis}-${edge}` });
    const cls = `board-coordinate board-coordinate-${axis === 'files' ? 'file' : 'rank'}`;
    for (const text of axis === 'files' ? FILE_LABELS : RANK_LABELS) labels.createSpan({ cls, text });
  }

  private renderHand({ hands }: Position, side: Side): void {
    const el = this.hands[side];
    el.empty();
    const pieces = countHand(hands[side]);
    if (!pieces.length) {
      const empty = el.createSpan({ cls: 'hands-empty', text: 'なし' });
      if (side === 'W') empty.addClass('hand-piece-opponent');
    }
    for (const { kind, count } of pieces) {
      const piece = el.createSpan({ cls: 'hand-piece', text: count > 1 ? `${kind}${count}` : kind });
      if (side === 'W') piece.addClass('hand-piece-opponent');
    }
  }
}
