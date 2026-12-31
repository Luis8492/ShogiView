import { IllegalMoveError } from '../engine/usi';
import type { SearchRequest, SearchResult } from '../engine/usi';
import { startPosition } from '../shogi/replay';
import { parseUsiMove, toSfen } from '../shogi/sfen';
import type { ParsedSource, Position } from '../shogi/types';
import type { Evaluation } from './evaluation';
import { evaluationOf, listPositions, recordKey, replayTo } from './record-positions';
import type { RecordPosition } from './record-positions';

export interface Engine {
  start(): Promise<void>;
  search(request: SearchRequest): Promise<SearchResult | null>;
  /** Stops the engine at once. A search that is running fails. */
  dispose(): void;
}

function hasBothKings({ board }: Position): boolean {
  const kings = board.map((row) => row.filter((piece) => piece?.kind === '玉' || piece?.kind === '王'));
  return ['B', 'W'].every((side) => kings.some((row) => row.some((piece) => piece?.side === side)));
}

/** Evaluates one position. Returns null if that is not possible. */
async function evaluate(engine: Engine, source: ParsedSource, target: RecordPosition, nodes: number): Promise<Evaluation | null> {
  const { position, moves } = replayTo(source, target);
  if (!hasBothKings(position)) return null;
  const startedAt = performance.now();
  const search = (command: string) => (
    engine.search({ position: command, sideSign: position.turn === 'B' ? 1 : -1, nodes })
  );
  const start = `sfen ${toSfen(startPosition(source))} 1`;
  // With the moves, the engine can take repetition into account.
  const result = await search(moves.length ? `${start} moves ${moves.join(' ')}` : start).catch((error: unknown) => {
    if (error instanceof IllegalMoveError) return search(`sfen ${toSfen(position)} 1`);
    throw error;
  });
  if (!result) return null;
  const { bestMove, ...rest } = result;
  return {
    ...rest,
    best: bestMove ? parseUsiMove(bestMove, position) ?? undefined : undefined,
    milliseconds: performance.now() - startedAt,
  };
}

export interface AnalysisProgress {
  done: number;
  total: number;
}

/**
 * What the engine found out about a record. The results stay when they are saved: the same record can also be
 * in another note, and saving can be undone.
 */
export class RecordAnalysis {
  readonly results = new Map<string, Evaluation>();
  private engine: Engine | null = null;
  private currentProgress: AnalysisProgress | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly createEngine: () => Engine) {}

  /** Null while no analysis is running. */
  get progress(): AnalysisProgress | null {
    return this.currentProgress;
  }

  get isInUse(): boolean {
    return this.listeners.size > 0 || this.currentProgress !== null || this.results.size > 0;
  }

  /** Runs the listener after every change. Returns the function that ends this. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Evaluates the positions without an evaluation, one after another. Ends when all are done or `stop` is called.
   * Returns how many could not be evaluated. `getNodes` tells how many nodes to search for the next position.
   */
  async run(source: ParsedSource, getNodes: () => number): Promise<number> {
    if (this.engine) return 0;
    const engine = this.createEngine();
    this.engine = engine;
    const isStopped = () => this.engine !== engine;
    const positions = listPositions(source);
    const open = positions.filter((position) => !evaluationOf(position, this.results));
    let failures = 0;
    let done = positions.length - open.length;
    this.setProgress({ done, total: positions.length });
    try {
      await engine.start();
      for (const position of open) {
        // The table of the engine keeps what it found so far, which helps with the next position.
        const evaluation = await evaluate(engine, source, position, getNodes());
        if (isStopped()) break;
        if (evaluation) this.results.set(position.id, evaluation);
        else failures += 1;
        done += 1;
        this.setProgress({ done, total: positions.length });
      }
      return failures;
    } catch (error) {
      if (isStopped()) return failures;
      throw error;
    } finally {
      if (!isStopped()) this.stop();
    }
  }

  stop(): void {
    this.engine?.dispose();
    this.engine = null;
    this.setProgress(null);
  }

  /** Stops the analysis and drops the results. */
  clear(): void {
    this.results.clear();
    this.stop();
  }

  private setProgress(progress: AnalysisProgress | null): void {
    this.currentProgress = progress;
    this.notify();
  }

  private notify(): void {
    for (const listener of Array.from(this.listeners)) listener();
  }
}

/**
 * Keeps the analysis of each record until Obsidian closes. Viewers come and go: Obsidian makes a new one
 * whenever a note is opened again or a comment changes.
 */
export class AnalysisStore {
  private readonly records = new Map<string, RecordAnalysis>();

  constructor(private readonly createEngine: () => Engine) {}

  /** Finds the analysis of a record by its moves. */
  get(source: ParsedSource): RecordAnalysis {
    for (const [key, analysis] of Array.from(this.records)) if (!analysis.isInUse) this.records.delete(key);
    const key = recordKey(source);
    const analysis = this.records.get(key) ?? new RecordAnalysis(this.createEngine);
    this.records.set(key, analysis);
    return analysis;
  }

  stopAll(): void {
    for (const analysis of Array.from(this.records.values())) analysis.stop();
  }
}
