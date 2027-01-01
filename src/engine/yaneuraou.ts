import scriptFile from '@mizarjp/yaneuraou.k-p/lib/yaneuraou.k-p.js.gz';
import wasmFile from '@mizarjp/yaneuraou.k-p/lib/yaneuraou.k-p.wasm.gz';
import threadFile from '@mizarjp/yaneuraou.k-p/lib/yaneuraou.k-p.worker.js.gz';

import { UsiClient } from './usi';
import type { SearchRequest, SearchResult, UsiPort } from './usi';

// This module is the only one that uses the engine, YaneuraOu, which is licensed under the GPL-3.0.

const HASH_MEGABYTES = 32;

// Workers in Obsidian can use Node.js, and the engine would then look for its files on the disk.
const HIDE_NODE = `for (const name of ['process', 'require', 'module', 'exports']) {
  Object.defineProperty(self, name, { value: undefined, configurable: true, writable: true });
}
`;

// The memory limit, in pages of 64 KiB. The engine needs 1408 to start and would reserve 4 GiB by default.
const WORKER = `${HIDE_NODE}
self.onmessage = async ({ data: { script, wasm, thread } }) => {
  try {
    importScripts(script);
    const engine = await YaneuraOu_K_P({
      locateFile: (file) => (file.endsWith('.wasm') ? wasm : thread),
      mainScriptUrlOrBlob: script,
      wasmMemory: new WebAssembly.Memory({ initial: 1408, maximum: 8192, shared: true }),
    });
    engine.addMessageListener((line) => self.postMessage({ line }));
    self.onmessage = ({ data }) => engine.postMessage(data);
    self.postMessage({ isLoaded: true });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
`;

type WorkerMessage = { line?: string; isLoaded?: boolean; error?: string };

async function unpack(base64: string): Promise<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** An engine that runs in the background, in workers of its own. */
export class YaneuraOu {
  private readonly urls: string[] = [];
  private worker: Worker | null = null;
  private client: UsiClient | null = null;
  private isDisposed = false;

  /** The engine needs memory that threads can share, which Obsidian does not offer on mobile. */
  static isSupported(): boolean {
    return typeof SharedArrayBuffer !== 'undefined' && typeof DecompressionStream !== 'undefined';
  }

  async start(): Promise<void> {
    const [script, wasm, thread] = await Promise.all([scriptFile, wasmFile, threadFile].map(unpack));
    if (this.isDisposed) throw new Error('The engine was stopped.');
    const worker = new Worker(this.createUrl([WORKER]));
    this.worker = worker;
    const port: UsiPort = { post: (command) => worker.postMessage(command), onLine: () => {} };
    const client = new UsiClient(port);
    this.client = client;
    await new Promise<void>((resolve, reject) => {
      const fail = (message: string) => {
        const error = new Error(message);
        reject(error);
        client.fail(error);
      };
      worker.onerror = (event) => fail(event.message);
      worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
        if (data.line !== undefined) port.onLine(data.line);
        else if (data.isLoaded) resolve();
        else fail(data.error ?? 'Unknown error');
      };
      worker.postMessage({
        script: this.createUrl([script]),
        wasm: this.createUrl([wasm], 'application/wasm'),
        thread: this.createUrl([HIDE_NODE, thread]),
      });
    });
    await client.init({
      USI_Hash: HASH_MEGABYTES, Threads: 1, MultiPV: 1, PvInterval: 0, USI_OwnBook: 'false', ConsiderationMode: 'true',
    });
  }

  search(request: SearchRequest): Promise<SearchResult | null> {
    if (!this.client) throw new Error('The engine is not running.');
    return this.client.search(request);
  }

  dispose(): void {
    this.isDisposed = true;
    this.worker?.terminate();
    this.client?.fail(new Error('The engine was stopped.'));
    this.urls.forEach((url) => URL.revokeObjectURL(url));
    this.urls.length = 0;
  }

  private createUrl(parts: BlobPart[], type = 'text/javascript'): string {
    const url = URL.createObjectURL(new Blob(parts, { type }));
    this.urls.push(url);
    return url;
  }
}
