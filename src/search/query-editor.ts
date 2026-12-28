import { BOARD_SIZE } from '../shogi/board';
import { JP_NUM_FULL, JP_NUM_KANJI } from '../shogi/notation';
import { parseSfen } from '../shogi/sfen';
import type { PieceKind, Position, Side } from '../shogi/types';
import { EMPTY_CODE, HAND_KINDS, PIECE_KINDS, SQUARE_COUNT, decodePiece, encodePiece } from './encoding';
import { renderPiece } from './piece-text';
import type { HandMode } from './query';
import { EditTool, QueryState } from './query-state';

const MAX_IN_HAND: Partial<Record<PieceKind, number>> = { 飛: 2, 角: 2, 歩: 18 };

interface SelectOption<T extends string> {
  value: T;
  label: string;
}

/** The part of the search panel where the conditions are set. */
export class QueryEditor {
  private readonly state = new QueryState();
  private tool: EditTool = 'toggle';
  private paletteSide: Side = 'B';
  private errorText = '';
  private isPaletteOpen = true;

  constructor(
    private readonly container: HTMLElement,
    private readonly onChange: () => void,
  ) {
    this.render();
  }

  getQuery() {
    return this.state.toQuery();
  }

  loadPosition(position: Position): void {
    this.state.loadPosition(position);
    this.tool = 'toggle';
    this.isPaletteOpen = false; // Leaves more room for the results.
    this.changed();
  }

  private changed(): void {
    this.errorText = '';
    this.render();
    this.onChange();
  }

  private render(): void {
    const focusKey = this.container.querySelector(':focus')?.getAttribute('data-focus-key');
    this.container.empty();
    this.renderSfenInput();
    this.renderHand('W');
    this.renderBoard();
    this.renderHand('B');
    this.renderActions();
    this.renderPalette();
    this.renderOptions();
    // Rendering replaces the elements, so give the keyboard focus back to the same control.
    if (focusKey) this.container.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus();
  }

  private button(
    parent: HTMLElement,
    text: string,
    onClick: () => void,
    { label, pressed, cls }: { label?: string; pressed?: boolean; cls?: string } = {},
  ): HTMLButtonElement {
    const el = parent.createEl('button', { text, attr: { type: 'button', 'data-focus-key': label ?? text } });
    if (label) el.setAttr('aria-label', label);
    if (cls) el.addClass(cls);
    if (pressed !== undefined) {
      el.setAttr('aria-pressed', String(pressed));
      el.toggleClass('is-active', pressed);
    }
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
        this.errorText = 'This is not a valid SFEN.';
        error.setText(this.errorText);
      }
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) load();
    });
    this.button(row, 'Load', load);
    const error = this.container.createDiv({ cls: 'shogi-search-error', text: this.errorText });
  }

  private renderHand(side: Side): void {
    if (this.state.handMode === 'ignore') return;
    const row = this.container.createDiv({ cls: 'shogi-search-hand' });
    row.createSpan({ cls: 'shogi-search-hand-side', text: side === 'B' ? '▲' : '△' });
    HAND_KINDS.forEach((kind, kindIndex) => {
      const cell = row.createEl('label', { cls: 'shogi-search-hand-piece' });
      cell.createSpan({ text: kind });
      const max = MAX_IN_HAND[kind] ?? 4;
      const input = cell.createEl('input', {
        attr: {
          type: 'number', min: '0', max: String(max), inputmode: 'numeric', 'data-focus-key': `hand-${side}-${kind}`,
        },
      });
      input.value = String(this.state.hands[side][kindIndex]);
      input.addEventListener('change', () => {
        const count = Math.max(0, Math.min(max, Math.floor(Number(input.value)) || 0));
        this.state.hands[side][kindIndex] = count;
        this.changed();
      });
    });
  }

  private renderBoard(): void {
    const board = this.container.createDiv({ cls: 'shogi-search-board' });
    board.setAttr('role', 'group');
    board.setAttr('aria-label', 'Position to search for');
    for (let square = 0; square < SQUARE_COUNT; square++) {
      const { code, isCondition } = this.state.cells[square];
      const piece = decodePiece(code);
      const file = JP_NUM_FULL[BOARD_SIZE - 1 - (square % BOARD_SIZE)];
      const rank = JP_NUM_KANJI[Math.floor(square / BOARD_SIZE)];
      const content = piece ? `${piece.side === 'B' ? '▲' : '△'}${piece.kind}` : 'empty';
      const cell = this.button(board, '', () => {
        this.state.applyTool(square, this.tool);
        this.changed();
      }, { label: `${file}${rank} ${content}`, pressed: isCondition, cls: 'shogi-search-cell' });
      cell.setAttr('data-focus-key', `square-${square}`);
      if (piece) renderPiece(cell, piece);
      else if (isCondition) cell.createSpan({ cls: 'shogi-search-empty-mark', text: '×' });
    }
  }

  private renderActions(): void {
    this.container.createDiv({
      cls: 'shogi-search-hint',
      text: 'Select squares to set conditions. Highlighted squares must match, × means empty.',
    });
    const row = this.container.createDiv({ cls: 'shogi-search-actions' });
    const action = (text: string, run: () => void) => this.button(row, text, () => {
      run();
      this.changed();
    });
    action('Select all', () => this.state.selectAll());
    action('Deselect all', () => this.state.deselectAll());
    action('Clear board', () => this.state.clear());
  }

  private renderPalette(): void {
    const details = this.container.createEl('details', { cls: 'shogi-search-place' });
    details.open = this.isPaletteOpen;
    details.addEventListener('toggle', () => {
      if (!details.isConnected) return; // The event arrives late, possibly after a re-render.
      this.isPaletteOpen = details.open;
      // The palette is hidden, so go back to the tool that needs no palette.
      if (!details.open && this.tool !== 'toggle') pick('toggle')();
    });
    details.createEl('summary', { text: 'Place pieces', attr: { 'data-focus-key': 'place' } });
    const tools = details.createDiv({ cls: 'shogi-search-actions' });
    const pick = (tool: EditTool) => () => {
      this.tool = tool;
      this.render();
    };
    this.button(tools, 'Pick squares', pick('toggle'), { pressed: this.tool === 'toggle' });
    this.button(tools, 'Must be empty', pick(EMPTY_CODE), { pressed: this.tool === EMPTY_CODE });
    this.button(tools, this.paletteSide === 'B' ? '▲ Sente' : '△ Gote', () => {
      this.paletteSide = this.paletteSide === 'B' ? 'W' : 'B';
      const selected = typeof this.tool === 'number' ? decodePiece(this.tool) : null;
      if (selected) this.tool = encodePiece({ side: this.paletteSide, kind: selected.kind });
      this.render();
    }, { label: 'Switch the side of the pieces to place' });

    const palette = details.createDiv({ cls: 'shogi-search-palette' });
    for (const kind of PIECE_KINDS) {
      const piece = { side: this.paletteSide, kind };
      const code = encodePiece(piece);
      const el = this.button(palette, '', pick(code), {
        label: `Place ${kind}`, pressed: this.tool === code, cls: 'shogi-search-palette-piece',
      });
      renderPiece(el, piece);
    }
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
