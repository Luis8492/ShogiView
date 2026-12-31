import { mateScore } from '../evaluation/evaluation';

/** Sends commands to a USI engine and receives its output line by line. */
export interface UsiPort {
  post(command: string): void;
  onLine: (line: string) => void;
}

export interface SearchRequest {
  /** What follows `position`, such as `startpos moves 7g7f`. */
  position: string;
  /** 1 if sente is to move, -1 if gote is. */
  sideSign: 1 | -1;
  nodes: number;
}

export interface SearchResult {
  /** From the point of view of sente, as in `Evaluation`. */
  score: number;
  mate?: number;
  /** In USI notation. Missing if there is no legal move. */
  bestMove?: string;
  depth?: string;
  nodes?: number;
}

/** Thrown when the engine takes a move of the record to be illegal. It would evaluate the position before that move. */
export class IllegalMoveError extends Error {}

type SearchInfo = Omit<SearchResult, 'bestMove'>;

/** Reads the score in an `info` line. Returns null for lines without one, and for bounds, which are not final. */
export function parseInfo(line: string, sideSign: 1 | -1): SearchInfo | null {
  if (!/^info (?!string)/.test(line) || /\b(?:lower|upper)bound\b/.test(line)) return null;
  const match = line.match(/ score (cp|mate) (\S+)/);
  if (!match) return null;
  const [, kind, value] = match;
  const field = (name: string) => line.match(new RegExp(` ${name} (\\d+)`))?.[1];
  const [depth, seldepth, nodes] = [field('depth'), field('seldepth'), field('nodes')];
  const info = {
    depth: depth && (seldepth ? `${depth}/${seldepth}` : depth),
    nodes: nodes ? Number(nodes) : undefined,
  };
  if (kind === 'cp') return { ...info, score: Number(value) * sideSign || 0 };
  // "mate -0" means that the side to move is already mated, so the sign has to be read from the text.
  const mate = Math.abs(parseInt(value, 10)) || 0;
  return { ...info, score: mateScore(value.startsWith('-') ? (-sideSign as 1 | -1) : sideSign, mate), mate };
}

/** Runs one search at a time. */
export class UsiClient {
  private waiting: { prefix: string; resolve: (line: string) => void; reject: (error: Error) => void } | null = null;
  private onInfo: ((line: string) => void) | null = null;

  constructor(private readonly port: UsiPort) {
    port.onLine = (line) => {
      if (line.startsWith('info')) this.onInfo?.(line);
      if (!this.waiting || !line.startsWith(this.waiting.prefix)) return;
      const { resolve } = this.waiting;
      this.waiting = null;
      resolve(line);
    };
  }

  /** Sends a command and waits for a line that starts with the given text. */
  private request(command: string, prefix: string): Promise<string> {
    return new Promise((resolve, reject) => {
      this.waiting = { prefix, resolve, reject };
      this.port.post(command);
    });
  }

  async init(options: Record<string, string | number>): Promise<void> {
    await this.request('usi', 'usiok');
    for (const [name, value] of Object.entries(options)) this.port.post(`setoption name ${name} value ${value}`);
    await this.request('isready', 'readyok');
  }

  /** Returns null if the engine does not tell how good the position is. */
  async search({ position, sideSign, nodes }: SearchRequest): Promise<SearchResult | null> {
    let info: SearchInfo | null = null;
    let hasIllegalMove = false;
    this.onInfo = (line) => {
      if (/illegal input move/i.test(line)) hasIllegalMove = true;
      info = parseInfo(line, sideSign) ?? info;
    };
    try {
      this.port.post(`position ${position}`);
      const [, move] = (await this.request(`go nodes ${nodes}`, 'bestmove')).split(' ');
      if (hasIllegalMove) throw new IllegalMoveError(position);
      if (move === 'resign') return { ...(info ?? { score: mateScore(-sideSign as 1 | -1, 0), mate: 0 }) };
      if (move === 'win') return { score: mateScore(sideSign, 0), mate: 0 };
      return info && { ...(info as SearchInfo), bestMove: move };
    } finally {
      this.onInfo = null;
    }
  }

  /** Ends the wait for an answer that will not come. */
  fail(error: Error): void {
    this.waiting?.reject(error);
    this.waiting = null;
  }
}
