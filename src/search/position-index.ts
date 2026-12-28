import { parseSource } from '../shogi/parse-source';
import { enumerateLines, walkPositions } from '../shogi/replay';
import type { MoveRef, SourceFormat } from '../shogi/types';
import { RECORD_SIZE, encodePosition } from './encoding';
import { PositionQuery, compileQuery, swapSides } from './query';

/** Where a record comes from. */
export interface GameLocation {
  path: string;
  /** Position among the shogi code blocks of the note, or null when the file itself is the record. */
  blockIndex: number | null;
}

export interface IndexedGame extends GameLocation {
  header: Record<string, string>;
  positionCount: number;
  /** One record per position; see encoding.ts. The arrays below are indexed by position id. */
  positions: Uint8Array;
  parentIds: Int32Array;
  lineIndexes: Uint16Array;
  moveIndexes: Int16Array;
  moveNumbers: Uint16Array;
}

/** Consecutive matching positions on one line of a game. */
export interface HitRun extends MoveRef {
  /** Id of the first matching position. */
  positionId: number;
  firstMove: number;
  lastMove: number;
  /** The run starts with a position that only matches with the sides swapped. */
  swapped: boolean;
}

export interface GameHit {
  game: IndexedGame;
  runs: HitRun[];
  positionCount: number;
}

export function indexGame(location: GameLocation, text: string, format: SourceFormat): IndexedGame {
  const source = parseSource(text, format);
  const count = enumerateLines(source.root).reduce((sum, line) => sum + line.moves.length, 1);
  const game: IndexedGame = {
    ...location,
    header: source.header,
    positionCount: count,
    positions: new Uint8Array(count * RECORD_SIZE),
    parentIds: new Int32Array(count),
    lineIndexes: new Uint16Array(count),
    moveIndexes: new Int16Array(count),
    moveNumbers: new Uint16Array(count),
  };
  walkPositions(source, ({ position, id, parentId, lineIndex, moveIndex, moveNumber }) => {
    encodePosition(position, game.positions, id * RECORD_SIZE);
    game.parentIds[id] = parentId;
    game.lineIndexes[id] = lineIndex;
    game.moveIndexes[id] = moveIndex;
    game.moveNumbers[id] = moveNumber;
  });
  return game;
}

/** Holds every known position and answers queries by scanning them. */
export class PositionIndex {
  private readonly gamesByPath = new Map<string, IndexedGame[]>();

  set(path: string, games: IndexedGame[]): void {
    if (games.length) this.gamesByPath.set(path, games);
    else this.gamesByPath.delete(path);
  }

  delete(path: string): void {
    this.gamesByPath.delete(path);
  }

  search(query: PositionQuery): GameHit[] {
    const matches = compileQuery(query);
    const matchesSwapped = query.includeSwapped ? compileQuery(swapSides(query)) : null;
    const hits: GameHit[] = [];

    for (const games of this.gamesByPath.values()) {
      for (const game of games) {
        const runs: HitRun[] = [];
        const runByPosition = new Map<number, HitRun>();
        for (let id = 0; id < game.positionCount; id++) {
          const base = id * RECORD_SIZE;
          const direct = matches(game.positions, base);
          if (!direct && !matchesSwapped?.(game.positions, base)) continue;
          let run = runByPosition.get(game.parentIds[id]);
          if (!run) {
            run = {
              positionId: id,
              lineIndex: game.lineIndexes[id],
              moveIndex: game.moveIndexes[id],
              firstMove: game.moveNumbers[id],
              lastMove: game.moveNumbers[id],
              swapped: !direct,
            };
            runs.push(run);
          } else if (run.lineIndex === game.lineIndexes[id]) {
            // Variations that branch off a matching position continue its run without extending it.
            run.lastMove = game.moveNumbers[id];
          }
          runByPosition.set(id, run);
        }
        if (runs.length) hits.push({ game, runs, positionCount: runByPosition.size });
      }
    }
    return hits.sort((a, b) =>
      a.game.path.localeCompare(b.game.path, undefined, { numeric: true })
      || (a.game.blockIndex ?? 0) - (b.game.blockIndex ?? 0));
  }
}
