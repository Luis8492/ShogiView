import { BOARD_SIZE, isPromotedKind, promoteKind } from '../shogi/board';
import { JP_NUM_FULL, JP_NUM_KANJI } from '../shogi/notation';
import { parseSfen } from '../shogi/sfen';
import type { PieceKind, Position, Side } from '../shogi/types';
import { DragController } from './drag-controller';
import { HAND_KINDS, SQUARE_COUNT, decodePiece } from './encoding';
import { renderPiece } from './piece-text';
import type { HandMode } from './query';
import { BOX_KINDS, DropZone, PieceSpot, QueryState } from './query-state';

interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface ButtonOptions {
  label?: string;
  focusKey?: string;
  pressed?: boolean;
  disabled?: boolean;
  cls?: string;
}

function isSameSpot(a: PieceSpot | null, b: PieceSpot): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The part of the search panel where the conditions are set. */
export class QueryEditor {
  private readonly state = new QueryState();
  private readonly drag: DragController<PieceSpot, DropZone>;
  /** Piece in hand or in the box that goes to the next place selected, for use without dragging. */
  private pickedPiece: PieceSpot | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly onChange: () => void,
  ) {
    this.drag = new DragController(container, (spot, zone) => {
      if (this.state.movePiece(spot, zone)) this.changed();
    });
    this.render();
  }

  getQuery() {
    return this.state.toQuery();
  }

  loadPosition(position: Position): void {
    this.state.loadPosition(position);
    this.changed();
  }

  private changed(): void {
    this.pickedPiece = null;
    this.render();
    this.onChange();
  }

  private render(): void {
    const focusKey = this.container.querySelector(':focus')?.getAttribute('data-focus-key');
    this.container.empty();
    this.renderSfenInput();
    this.renderHand('W');
    const boardRow = this.container.createDiv({ cls: 'shogi-search-board-row' });
    this.renderBoard(boardRow);
    this.renderBox(boardRow);
    this.renderHand('B');
    this.renderActions();
    this.renderOptions();
    // Rendering replaces the elements, so give the keyboard focus back to the same control.
    if (focusKey) this.container.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus();
  }

  private button(
    parent: HTMLElement,
    text: string,
    onClick: (event: MouseEvent) => void,
    { label, focusKey, pressed, disabled, cls }: ButtonOptions = {},
  ): HTMLButtonElement {
    const el = parent.createEl('button', { text, attr: { type: 'button', 'data-focus-key': focusKey ?? text } });
    if (label) el.setAttr('aria-label', label);
    if (cls) el.addClass(cls);
    if (pressed !== undefined) {
      el.setAttr('aria-pressed', String(pressed));
      el.toggleClass('is-active', pressed);
    }
    el.disabled = disabled ?? false;
    el.onclick = onClick;
    return el;
  }

  private renderSfenInput(): void {
    const row = this.container.createDiv({ cls: 'shogi-search-sfen' });
    const input = row.createEl('input', {
      attr: { type: 'text', placeholder: 'Paste SFEN', 'aria-label': 'SFEN', 'data-focus-key': 'sfen' },
    });
    const load = () => {
      if (!input.value.trim()) return;
      try {
        this.loadPosition(parseSfen(input.value));
      } catch {
        error.setText('This is not a valid SFEN.');
      }
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) load();
    });
    this.button(row, 'Load', load);
    const error = this.container.createDiv({ cls: 'shogi-search-error' });
  }

  /** A row or column of pieces that are not on the board. */
  private renderStock(parent: HTMLElement, zone: DropZone, label: string): HTMLElement {
    const stock = parent.createDiv({ cls: 'shogi-search-stock' });
    stock.setAttr('role', 'group');
    stock.setAttr('aria-label', label);
    this.drag.addTarget(stock, zone);
    stock.addEventListener('click', () => this.putPickedPiece(zone));
    return stock;
  }

  /** A piece in hand or in the box: drag it, or select it and then the place to put it. */
  private renderStockPiece(stock: HTMLElement, spot: PieceSpot & { kind: PieceKind }, zone: DropZone, label: string): void {
    const piece = this.state.pieceAt(spot);
    const count = spot.type === 'hand' ? this.state.handCount(spot.side, spot.kind) : this.state.boxCount(spot.kind);
    const el = this.button(stock, '', () => {
      if (this.putPickedPiece(zone) || !piece) return;
      this.pickedPiece = isSameSpot(this.pickedPiece, spot) ? null : spot;
      this.render();
    }, {
      label: `${label}: ${count}`,
      focusKey: label,
      pressed: isSameSpot(this.pickedPiece, spot),
      cls: 'shogi-search-stock-piece',
    });
    // Not disabled, because another piece can still be put here.
    el.toggleClass('is-empty', !piece);
    renderPiece(el, { side: spot.type === 'hand' ? spot.side : 'B', kind: spot.kind });
    el.createSpan({ cls: 'shogi-search-stock-count', text: String(count) });
    if (piece) this.drag.addSource(el, spot);
  }

  private putPickedPiece(zone: DropZone): boolean {
    if (!this.pickedPiece || !this.state.movePiece(this.pickedPiece, zone)) return false;
    this.changed();
    return true;
  }

  private renderHand(side: Side): void {
    const mark = side === 'B' ? '▲' : '△';
    const zone: DropZone = { type: 'hand', side };
    const stock = this.renderStock(this.container, zone, `${mark} pieces in hand`);
    stock.toggleClass('is-ignored', this.state.handMode === 'ignore');
    stock.createSpan({ cls: 'shogi-search-hand-side', text: mark });
    for (const kind of HAND_KINDS) {
      this.renderStockPiece(stock, { type: 'hand', side, kind }, zone, `${mark}${kind} in hand`);
    }
  }

  private renderBoard(parent: HTMLElement): void {
    const board = parent.createDiv({ cls: 'shogi-search-board' });
    board.setAttr('role', 'group');
    board.setAttr('aria-label', 'Position to search for');
    for (let square = 0; square < SQUARE_COUNT; square++) this.renderSquare(board, square);
  }

  private renderSquare(board: HTMLElement, square: number): void {
    const { code, isCondition } = this.state.cells[square];
    const piece = decodePiece(code);
    const file = JP_NUM_FULL[BOARD_SIZE - 1 - (square % BOARD_SIZE)];
    const rank = JP_NUM_KANJI[Math.floor(square / BOARD_SIZE)];
    const content = piece ? `${piece.side === 'B' ? '▲' : '△'}${piece.kind}` : 'empty';
    const cell = this.button(board, '', (event) => {
      if (this.putPickedPiece({ type: 'square', square })) return;
      if (event.shiftKey) this.state.extendConditions(square);
      else this.state.toggleCondition(square);
      this.changed();
    }, {
      label: `${file}${rank} ${content}`, focusKey: `square-${square}`, pressed: isCondition, cls: 'shogi-search-cell',
    });
    cell.toggleClass('is-last-touched', square === this.state.activeSquare);
    this.drag.addTarget(cell, { type: 'square', square });
    if (!piece) {
      if (isCondition) cell.createSpan({ cls: 'shogi-search-empty-mark', text: '×' });
      return;
    }
    renderPiece(cell, piece);
    this.drag.addSource(cell, { type: 'square', square });
    cell.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if ((event as PointerEvent).pointerType === 'touch') return; // A long press picks the piece up.
      this.state.turnOver(square);
      this.changed();
    });
  }

  private renderBox(parent: HTMLElement): void {
    const zone: DropZone = { type: 'box' };
    const stock = this.renderStock(parent, zone, 'Pieces not in use');
    stock.addClass('is-vertical');
    for (const kind of BOX_KINDS) this.renderStockPiece(stock, { type: 'box', kind }, zone, `${kind} not in use`);
  }

  private renderActions(): void {
    this.container.createDiv({
      cls: 'shogi-search-hint',
      text: this.pickedPiece
        ? 'Select where to put this piece.'
        : 'Highlighted squares must match, × means empty. '
          + 'Shift-click selects a rectangle, right-click turns a piece over.',
    });
    const row = this.container.createDiv({ cls: 'shogi-search-actions' });
    const action = (text: string, run: () => void, disabled = false) => this.button(row, text, () => {
      run();
      this.changed();
    }, { disabled });
    action('Select all', () => this.state.setAllConditions(true));
    action('Deselect all', () => this.state.setAllConditions(false));
    action('Clear board', () => this.state.clear());
    action('Reset board', () => this.state.reset());

    // The same as right-clicking, for touch and keyboard.
    const square = this.state.activeSquare;
    const kind = square === null ? undefined : this.state.pieceAt({ type: 'square', square })?.kind;
    const isPromoted = kind !== undefined && isPromotedKind(kind);
    const canPromote = kind !== undefined && promoteKind(kind) !== kind;
    action('Switch side', () => { if (square !== null) this.state.switchSide(square); }, !kind);
    action(isPromoted ? 'Unpromote' : 'Promote', () => {
      if (square !== null) this.state.togglePromotion(square);
    }, !isPromoted && !canPromote);
  }

  private renderOptions(): void {
    const options = this.container.createDiv({ cls: 'shogi-search-options' });
    this.select<HandMode>(options, 'Pieces in hand', this.state.handMode, [
      { value: 'ignore', label: 'Ignore' },
      { value: 'at-least', label: 'At least' },
      { value: 'exact', label: 'Exactly' },
    ], (value) => { this.state.handMode = value; });
    this.select<Side | 'any'>(options, 'Side to move', this.state.turn ?? 'any', [
      { value: 'any', label: 'Either' },
      { value: 'B', label: '▲ Sente' },
      { value: 'W', label: '△ Gote' },
    ], (value) => { this.state.turn = value === 'any' ? null : value; });

    const swapped = this.container.createEl('label', { cls: 'shogi-search-swapped' });
    const checkbox = swapped.createEl('input', { attr: { type: 'checkbox', 'data-focus-key': 'swapped' } });
    swapped.createSpan({ text: 'Also match with sides swapped' });
    checkbox.checked = this.state.includeSwapped;
    checkbox.addEventListener('change', () => {
      this.state.includeSwapped = checkbox.checked;
      this.changed();
    });
  }

  private select<T extends string>(
    parent: HTMLElement,
    label: string,
    value: T,
    choices: SelectOption<T>[],
    apply: (value: T) => void,
  ): void {
    const row = parent.createEl('label', { cls: 'shogi-search-option' });
    row.createSpan({ text: label });
    const select = row.createEl('select', { cls: 'dropdown', attr: { 'data-focus-key': label } });
    for (const choice of choices) select.createEl('option', { text: choice.label, attr: { value: choice.value } });
    select.value = value;
    select.addEventListener('change', () => {
      apply(select.value as T);
      this.changed();
    });
  }
}
