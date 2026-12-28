import type { SourceFormat } from '../shogi/types';

export interface ShogiBlock {
  format: SourceFormat;
  text: string;
  /** Line of the opening fence, 0-based. */
  line: number;
}

const FORMATS: SourceFormat[] = ['kif', 'sfen', 'bod', 'csa'];
export const KIF_FILE_EXTENSIONS = ['kif', 'kifu'];

// Quote markers, then an optional list marker, then the fence and the language.
const OPENING_FENCE_RE = /^((?:[ \t]*>)*)([ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)*)(`{3,}|~{3,})[ \t]*([^\s`]*)/;

function stripQuoteMarkers(line: string, depth: number): string {
  let rest = line;
  for (let i = 0; i < depth; i++) rest = rest.replace(/^[ \t]*>/, '');
  return rest;
}

/** Finds the code blocks this plugin renders, including those inside quotes, callouts and lists. */
export function extractShogiBlocks(markdown: string): ShogiBlock[] {
  const blocks: ShogiBlock[] = [];
  const lines = markdown.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const opening = lines[i].match(OPENING_FENCE_RE);
    if (!opening) continue;
    const [, quotes, , fence, language] = opening;
    const depth = quotes.replace(/[^>]/g, '').length;
    const closingRe = new RegExp(`^[ \\t]*\\${fence[0]}{${fence.length},}[ \\t]*$`);
    const start = i;
    const content: string[] = [];
    for (i += 1; i < lines.length; i++) {
      // A block inside a quote also ends where the quote ends.
      if (depth > 0 && !/^[ \t]*>/.test(lines[i])) {
        i -= 1;
        break;
      }
      const line = stripQuoteMarkers(lines[i], depth);
      if (closingRe.test(line)) break;
      content.push(line);
    }
    const format = FORMATS.find((name) => name === language);
    if (format) blocks.push({ format, text: content.join('\n'), line: start });
  }
  return blocks;
}

/** Decodes a KIF file, which is UTF-8 or, more often, Shift_JIS. */
export function decodeKifFile(data: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('shift_jis').decode(data);
  }
}

/** Identifies a record by its content, ignoring indentation and blank lines. */
export function sourceKey(format: SourceFormat, text: string): string {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return `${format}\n${lines.join('\n')}`;
}
