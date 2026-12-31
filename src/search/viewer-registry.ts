import type { EvalUnit } from '../evaluation/evaluation';
import type { KifViewerHandle } from '../kif-viewer';
import type { BoardStyle } from '../settings';
import type { MoveRef } from '../shogi/types';
import type { LineRange } from './sources';

const PENDING_LIFETIME_MS = 10_000;

/** Where a record is stored. */
export interface RecordLocation {
  path: string;
  /** See `sourceKey`. */
  key: string;
  /** Line of the code block in the note. Null when unknown or when the file itself is the record. */
  line: number | null;
}

/** What a viewer on screen shows. */
export interface ViewerLocation {
  path: string;
  key: string;
  /** Lines of the section the viewer is in, which can be a whole callout or list. Null when unknown. */
  lines: LineRange | null;
}

interface LiveViewer {
  locate: () => ViewerLocation;
  handle: KifViewerHandle;
}

function isAt({ path, key, lines }: ViewerLocation, target: RecordLocation): boolean {
  if (path !== target.path || key !== target.key) return false;
  return lines === null || target.line === null || (lines.start <= target.line && target.line <= lines.end);
}

function passFocus(from: HTMLElement, to: HTMLElement): void {
  const { activeElement } = from.ownerDocument;
  if (!activeElement || !from.contains(activeElement)) return;
  // The new viewer is not in the document yet.
  window.requestAnimationFrame(() => to.focus({ preventScroll: true }));
}

/**
 * Moves viewers to a position chosen elsewhere, such as in the search results. The viewer may already be
 * on screen, or Obsidian may create it some time later, so a request stays valid for a short while.
 */
export class ViewerRegistry {
  private readonly viewers = new Set<LiveViewer>();
  private pending: { target: RecordLocation; getRef: () => MoveRef; expires: number; replaced?: KifViewerHandle } | null = null;

  /** Adds a viewer and returns the function that removes it. */
  add(handle: KifViewerHandle, locate: () => ViewerLocation): () => void {
    const viewer = { handle, locate };
    this.viewers.add(viewer);
    if (this.pending && Date.now() < this.pending.expires && isAt(locate(), this.pending.target)) {
      handle.goTo(this.pending.getRef());
      if (this.pending.replaced) passFocus(this.pending.replaced.container, handle.container);
    }
    return () => this.viewers.delete(viewer);
  }

  setBoardStyle(style: BoardStyle): void {
    for (const { handle } of this.viewers) handle.setBoardStyle(style);
  }

  setEvalUnit(unit: EvalUnit): void {
    for (const { handle } of this.viewers) handle.setEvalUnit(unit);
  }

  show(target: RecordLocation, ref: MoveRef): void {
    this.setPending(target, () => ref);
    for (const { handle, locate } of this.viewers) {
      if (isAt(locate(), target)) handle.goTo(ref);
    }
  }

  /**
   * Obsidian replaces a viewer when the text of its record changes. This gives the new viewer the
   * position the old one was showing at the end, and the keyboard focus if the old one had it.
   */
  handOver(handle: KifViewerHandle, target: RecordLocation): void {
    this.setPending(target, () => handle.currentRef(), handle);
  }

  private setPending(target: RecordLocation, getRef: () => MoveRef, replaced?: KifViewerHandle): void {
    this.pending = { target, getRef, replaced, expires: Date.now() + PENDING_LIFETIME_MS };
  }
}
