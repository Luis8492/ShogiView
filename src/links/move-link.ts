import { enumerateLines } from '../shogi/replay';
import type { MoveRef, VariationLine } from '../shogi/types';

interface Branch {
  /** Number of the first move of the variation, as in `変化：38手`. */
  start: number;
  /** 1 for the first variation that starts at this move, 2 for the second, and so on. */
  ordinal: number;
}

/** The part of a link after `#`, such as `KIF2/var38/move42`. */
export interface MoveLink {
  /** Which KIF block of the note, from 1. Null if the link does not say. */
  gameNumber: number | null;
  /** The variations to follow from the main line. */
  branches: Branch[];
  /** 0 for the starting position. */
  moveNumber: number;
}

const MOVE_LINK_RE = /^(?:kif(\d+)\/)?((?:var\d+(?:-\d+)?\/)*)move(\d+)$/;
const BRANCH_RE = /var(\d+)(?:-(\d+))?\//g;

/** Brings links typed by hand into the usual form. They can also use the Japanese words, as in `棋譜2/変化38手/42手`. */
function normalizeSubpath(subpath: string): string {
  // NFKC turns full-width digits, slashes and hyphens into the plain ones.
  return subpath.replace(/^#/, '').normalize('NFKC').replace(/\s/g, '').toLowerCase()
    .replace(/棋譜(\d+)/, 'kif$1')
    .replace(/変化(\d+)手/g, 'var$1')
    .replace(/(^|\/)(\d+)手目?$/, '$1move$2');
}

export function parseMoveLink(subpath: string): MoveLink | null {
  const match = normalizeSubpath(subpath).match(MOVE_LINK_RE);
  if (!match) return null;
  const [, gameNumber, branches, moveNumber] = match;
  return {
    gameNumber: gameNumber ? parseInt(gameNumber, 10) : null,
    branches: Array.from(branches.matchAll(BRANCH_RE)).map(([, start, ordinal]) => ({
      start: parseInt(start, 10),
      ordinal: ordinal ? parseInt(ordinal, 10) : 1,
    })),
    moveNumber: parseInt(moveNumber, 10),
  };
}

function variationsFrom(line: VariationLine, start: number): VariationLine[] {
  const all = [...line.leadVariations];
  for (const move of line.moves) all.push(...move.variations);
  return all.filter((variation) => variation.startMoveNumber === start);
}

/** Finds the position a link points at. Returns null if the record has no such move. */
export function resolveMoveLink(root: VariationLine, { branches, moveNumber }: MoveLink): MoveRef | null {
  let line: VariationLine | undefined = root;
  for (const { start, ordinal } of branches) {
    line = variationsFrom(line, start)[ordinal - 1];
    if (!line) return null;
  }
  if (moveNumber === 0 && line === root) return { lineIndex: 0, moveIndex: -1 };
  const moveIndex = line.moves.findIndex((move) => move.n === moveNumber);
  return moveIndex < 0 ? null : { lineIndex: enumerateLines(root).indexOf(line), moveIndex };
}

/** Writes the part of a link that names the move, such as `var38/move42`. */
export function formatMovePath(root: VariationLine, { lineIndex, moveIndex }: MoveRef): string {
  let line = enumerateLines(root)[lineIndex];
  let path = `move${line.moves[moveIndex]?.n ?? 0}`;
  while (line.parent) {
    const { startMoveNumber: start, parent } = line;
    const ordinal = variationsFrom(parent.line, start).indexOf(line) + 1;
    path = `var${start}${ordinal > 1 ? `-${ordinal}` : ''}/${path}`;
    line = parent.line;
  }
  return path;
}
