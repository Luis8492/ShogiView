const MOUSE_THRESHOLD_PX = 4;
const TOUCH_HOLD_MS = 250;
const TOUCH_SLOP_PX = 8;

interface Press<Source> {
  pointerId: number;
  source: Source;
  element: HTMLElement;
  startX: number;
  startY: number;
  /** Set for touch until the finger has rested long enough; moving earlier scrolls instead. */
  holdTimer: number | null;
  /** The copy of the piece under the pointer; null until the drag has started. */
  ghost: HTMLElement | null;
  target: HTMLElement | null;
}

/**
 * Drags elements within `root` using pointer events, because HTML drag and drop does not work with touch.
 * The listeners sit on `root`, so the elements inside it can be replaced at any time.
 */
export class DragController<Source, Target> {
  private sources = new WeakMap<HTMLElement, Source>();
  private targets = new WeakMap<HTMLElement, Target>();
  private press: Press<Source> | null = null;
  private suppressClick = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly onDrop: (source: Source, target: Target) => void,
  ) {
    root.addEventListener('pointerdown', (event) => this.handleDown(event));
    root.addEventListener('pointermove', (event) => this.handleMove(event));
    root.addEventListener('pointerup', (event) => this.handleUp(event));
    root.addEventListener('pointercancel', () => this.end());
    // Once a piece is held, moving the finger must not scroll the panel or swipe the mobile drawer.
    root.addEventListener('touchmove', (event) => {
      if (!this.press?.ghost) return;
      event.preventDefault();
      event.stopPropagation();
    }, { passive: false });
    root.addEventListener('click', (event) => {
      if (!this.suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true });
  }

  addSource(element: HTMLElement, source: Source): void {
    this.sources.set(element, source);
    element.addClass('is-draggable');
  }

  addTarget(element: HTMLElement, target: Target): void {
    this.targets.set(element, target);
  }

  private closest(start: Element | null, map: WeakMap<HTMLElement, unknown>): HTMLElement | null {
    for (let el = start; el && el !== this.root; el = el.parentElement) {
      if (map.has(el as HTMLElement)) return el as HTMLElement;
    }
    return null;
  }

  private handleDown(event: PointerEvent): void {
    this.end();
    if (event.button !== 0 || event.ctrlKey || !event.isPrimary) return;
    const element = this.closest(event.target as Element, this.sources);
    const source = element && this.sources.get(element);
    if (!element || !source) return;
    element.setPointerCapture(event.pointerId);
    const press: Press<Source> = {
      pointerId: event.pointerId,
      source,
      element,
      startX: event.clientX,
      startY: event.clientY,
      holdTimer: null,
      ghost: null,
      target: null,
    };
    this.press = press;
    if (event.pointerType === 'touch') {
      press.holdTimer = window.setTimeout(() => {
        press.holdTimer = null;
        this.begin(press, press.startX, press.startY);
      }, TOUCH_HOLD_MS);
    }
  }

  private handleMove(event: PointerEvent): void {
    const { press } = this;
    if (!press || event.pointerId !== press.pointerId) return;
    if (!event.buttons) {
      this.end(); // The release happened where it could not be seen.
      return;
    }
    if (!press.ghost) {
      const distance = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);
      if (press.holdTimer !== null) {
        if (distance > TOUCH_SLOP_PX) this.end();
        return;
      }
      if (distance < MOUSE_THRESHOLD_PX) return;
      this.begin(press, event.clientX, event.clientY);
    }
    this.follow(press, event.clientX, event.clientY);
  }

  private handleUp(event: PointerEvent): void {
    const { press } = this;
    if (!press || event.pointerId !== press.pointerId) return;
    const target = press.target && this.targets.get(press.target);
    if (press.ghost) {
      // The browser still sends a click for this release.
      this.suppressClick = true;
      window.setTimeout(() => { this.suppressClick = false; }, 0);
    }
    this.end();
    if (target) this.onDrop(press.source, target);
  }

  private begin(press: Press<Source>, x: number, y: number): void {
    press.ghost = this.root.createDiv({ cls: 'shogi-search-ghost' });
    const piece = press.element.querySelector('.shogi-search-piece');
    if (piece) press.ghost.appendChild(piece.cloneNode(true));
    press.element.addClass('is-dragged');
    this.root.addClass('is-dragging');
    this.follow(press, x, y);
  }

  private follow(press: Press<Source>, x: number, y: number): void {
    const rootRect = this.root.getBoundingClientRect();
    press.ghost?.style.setProperty('transform', `translate(${x - rootRect.left}px, ${y - rootRect.top}px)`);
    const target = this.closest(this.root.ownerDocument.elementFromPoint(x, y), this.targets);
    if (target === press.target) return;
    press.target?.removeClass('is-drop-target');
    target?.addClass('is-drop-target');
    press.target = target;
  }

  private end(): void {
    const { press } = this;
    if (!press) return;
    if (press.holdTimer !== null) window.clearTimeout(press.holdTimer);
    press.ghost?.remove();
    press.target?.removeClass('is-drop-target');
    press.element.removeClass('is-dragged');
    this.root.removeClass('is-dragging');
    this.press = null;
  }
}
