import type { KifViewerHandle } from '../kif-viewer';
import type { MoveRef } from '../shogi/types';

const PENDING_LIFETIME_MS = 10_000;

export interface ViewerLocation {
  path: string;
  /** See `sourceKey`. */
  key: string;
  /** Line of the code block in the note. Null when unknown or when the file itself is the record. */
  line: number | null;
}

interface LiveViewer {
  locate: () => ViewerLocation;
  handle: KifViewerHandle;
}

function isSameLocation(a: ViewerLocation, b: ViewerLocation): boolean {
  return a.path === b.path && a.key === b.key && (a.line === null || b.line === null || a.line === b.line);
}

/**
 * Moves viewers to the position chosen in the search results. The viewer may already be on screen, or
 * Obsidian may create it some time after the note opens, so a request stays valid for a short while.
 */
export class ViewerRegistry {
  private readonly viewers = new Set<LiveViewer>();
  private pending: { target: ViewerLocation; ref: MoveRef; expires: number } | null = null;

  /** Adds a viewer and returns the function that removes it. */
  add(handle: KifViewerHandle, locate: () => ViewerLocation): () => void {
    const viewer = { handle, locate };
    this.viewers.add(viewer);
    if (this.pending && Date.now() < this.pending.expires && isSameLocation(this.pending.target, locate())) {
      handle.goTo(this.pending.ref);
    }
    return () => this.viewers.delete(viewer);
  }

  show(target: ViewerLocation, ref: MoveRef): void {
    this.pending = { target, ref, expires: Date.now() + PENDING_LIFETIME_MS };
    for (const { handle, locate } of this.viewers) {
      if (isSameLocation(target, locate())) handle.goTo(ref);
    }
  }
}
