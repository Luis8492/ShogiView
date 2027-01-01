import { isEvaluationLine, readEvaluation } from '../evaluation/evaluation-comment';
import { promoteKind } from './board';
import { JAPANESE_KIND_MAP, JP_NUM_FULL, JP_NUM_KANJI, PIECE_NAME_PATTERN, parseSquare } from './notation';
import { enumerateLines } from './replay';
import type { Commented, ParsedMove, PieceKind, Square, VariationLine } from './types';

interface PieceTokenInfo {
  kind: PieceKind;
  raw: string;
  promoted?: boolean;
  promotionDeclined?: boolean;
}

const PIECE_DIRECTIONS_RE = /(右|左|直|上|引|寄)/g;

function parsePieceToken(token: string): PieceTokenInfo | null {
  const raw = token;
  if (!token) return null;

  let working = token;
  let promoted = false;
  let promotionDeclined = false;

  if (working.endsWith('不成')) {
    promotionDeclined = true;
    working = working.slice(0, -2);
  } else if (working.endsWith('成')) {
    promoted = true;
    working = working.slice(0, -1);
  }

  working = working.replace(PIECE_DIRECTIONS_RE, '');

  const baseKind = JAPANESE_KIND_MAP[working];
  if (!baseKind) return null;

  let resultingKind = baseKind;
  if (promoted && !promotionDeclined) {
    const promotedKind = promoteKind(baseKind);
    if (promotedKind !== baseKind) {
      resultingKind = promotedKind;
    } else {
      promoted = false;
    }
  }

  if (promotionDeclined) {
    promoted = false;
  }

  return {
    kind: resultingKind,
    raw,
    promoted: promoted ? true : undefined,
    promotionDeclined: promotionDeclined ? true : undefined,
  };
}

export function createRootLine(): VariationLine {
  return { startMoveNumber: 1, moves: [], leadVariations: [], isExpanded: true, sourceLine: 0, commentLines: [], evaluationLines: [] };
}

function addComment(target: Commented, text: string, sourceLine: number): void {
  if (isEvaluationLine(text)) {
    target.evaluationLines.push(sourceLine);
    return;
  }
  target.comment = target.comment ? `${target.comment}\n${text}` : text;
  target.commentLines.push(sourceLine);
}

// Very small KIF move parser for lines like:
// "   1 ２六歩(27)( 0:12/00:00:12)" or with comments lines starting with '*'
export function parseKif(text: string): { header: Record<string,string>, root: VariationLine } {
  const header: Record<string,string> = {};
  const root = createRootLine();
  interface ParseContext { line: VariationLine; prevMove?: ParsedMove; }
  const rootContext: ParseContext = { line: root };
  const contextStack: ParseContext[] = [rootContext];

  const lines = text.split(/\r?\n/);
  const piecePattern = `(${PIECE_NAME_PATTERN}(?:右|左|直|上|引|寄)*(?:成|不成)?)`;
  const moveRe = new RegExp(`^\\s*(\\d+)\\s+((?:同(?:\\s|\\u3000)?)|[${JP_NUM_FULL}1-9${JP_NUM_KANJI}]{2})${piecePattern}(打?)(?:\\((\\d{2})\\))?(?:\\(([^\\)]*)\\))?`);
  const variationRe = /^変化：(\d+)手/;

  for (const [sourceLine, raw] of Array.from(lines.entries())) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('----')) continue;

    const variationMatch = trimmed.match(variationRe);
    if (variationMatch) {
      const start = parseInt(variationMatch[1], 10);
      const targetNumber = start - 1;
      let anchorContext: ParseContext | undefined;
      let anchorMove: ParsedMove | undefined;
      if (start === 1) {
        anchorContext = rootContext;
      } else {
        for (let i = contextStack.length - 1; i >= 0; i--) {
          const ctx = contextStack[i];
          const mv = ctx.line.moves.find(m => m.n === targetNumber);
          if (mv) {
            anchorContext = ctx;
            anchorMove = mv;
            break;
          }
        }
      }
      if (!anchorContext) {
        anchorContext = rootContext;
        anchorMove = undefined;
      }
      while (contextStack.length && contextStack[contextStack.length - 1] !== anchorContext) {
        contextStack.pop();
      }
      const anchorMoveCount = anchorMove ? (anchorContext.line.moves.indexOf(anchorMove) + 1) : 0;
      const variationLine: VariationLine = {
        startMoveNumber: start,
        moves: [],
        parent: { line: anchorContext.line, anchorMoveCount },
        leadVariations: [],
        isExpanded: false,
        sourceLine,
        commentLines: [],
        evaluationLines: [],
      };
      if (anchorMove) {
        anchorMove.variations.push(variationLine);
      } else {
        anchorContext.line.leadVariations.push(variationLine);
      }
      contextStack.push({ line: variationLine, prevMove: anchorMove });
      continue;
    }

    // Before the headers, because a comment can contain a full-width colon too.
    if (trimmed.startsWith('*')) {
      const { line: current } = contextStack[contextStack.length - 1];
      addComment(current.moves[current.moves.length - 1] ?? current, trimmed.slice(1).trim(), sourceLine);
      continue;
    }

    if (trimmed.includes('：')) {
      const [k, v] = trimmed.split('：');
      if (k && v) header[k.trim()] = v.trim();
      continue;
    }

    const m = line.match(moveRe);
    if (m) {
      const ctx = contextStack[contextStack.length - 1];
      const n = parseInt(m[1], 10);
      const toToken = m[2].replace(/[\s\u3000]/g, '');
      let to: Square | undefined;
      if (toToken === '同') {
        if (ctx.prevMove?.to) {
          to = { ...ctx.prevMove.to };
        }
      } else {
        try {
          to = parseSquare(toToken);
        } catch {
          to = undefined;
        }
      }
      if (!to) continue;
      const pieceToken = parsePieceToken(m[3]);
      if (!pieceToken) continue;
      const { kind, raw, promoted, promotionDeclined } = pieceToken;
      const drop = m[4] === '打';
      let from: Square | undefined;
      if (m[5]) {
        const f = parseInt(m[5][0], 10);
        const r = parseInt(m[5][1], 10);
        from = { f, r };
      }
      const timestamp = m[6]?.trim();
      const mv: ParsedMove = {
        n,
        to,
        from,
        kind,
        rawKind: raw,
        promoted,
        promotionDeclined,
        drop,
        timestamp,
        rawTo: toToken || undefined,
        variations: [],
        areVariationsExpanded: false,
        sourceLine,
        commentLines: [],
        evaluationLines: [],
      };
      if (ctx.line.parent && !ctx.line.moves.length) {
        // A comment between 変化 and the first move of the variation describes that move.
        mv.comment = ctx.line.comment;
        mv.commentLines = ctx.line.commentLines;
        mv.evaluationLines = ctx.line.evaluationLines;
        ctx.line.comment = undefined;
        ctx.line.commentLines = [];
        ctx.line.evaluationLines = [];
      }
      ctx.line.moves.push(mv);
      ctx.prevMove = mv;
    }
  }

  // After the moves, because a line of play can start by capturing on the square of the move before it.
  const readEvaluations = (target: Commented, to?: Square) => {
    target.evaluation = readEvaluation(target.evaluationLines.map((idx) => lines[idx].trim().slice(1).trim()), to);
  };
  readEvaluations(root);
  for (const line of enumerateLines(root)) for (const move of line.moves) readEvaluations(move, move.to);
  return { header, root };
}
