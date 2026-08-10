import type { BoardWidthMode, ControlButtonLabelMode } from './settings';
// --- Types & helpers ---
export interface RenderChildLike {
  registerInterval(id: number): void;
  register(cleanup: () => void): void;
  registerDomEvent(
    element: EventTarget,
    event: string,
    handler: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
}

export interface RenderContextLike {
  addChild(child: RenderChildLike): void;
}

export interface RenderKifOptions {
  createRenderChild?: (container: HTMLElement) => RenderChildLike;
  controlButtonLabelMode?: ControlButtonLabelMode;
  boardWidthMode?: BoardWidthMode;
  boardWrapperWidth?: number;
  sourceFormat?: 'kif' | 'sfen' | 'bod' | 'csa';
}
type Side = 'B' | 'W'; // B=先手, W=後手

type PieceKind = '歩'|'香'|'桂'|'銀'|'金'|'角'|'飛'|'玉'|'王'|'と'|'成香'|'成桂'|'成銀'|'馬'|'龍';
interface Piece { side: Side; kind: PieceKind; }
interface Move {
  n: number;             // 手数
  to: { f: number; r: number }; // 先(行き先): file(筋)1-9, rank(段)1-9
  from?: { f: number; r: number };// 元位置 例: (27)
  kind?: PieceKind;      // 記載の駒
  rawKind?: string;      // 表示用の駒表記（例: 歩成）
  promoted?: boolean;    // 成った指し手か
  promotionDeclined?: boolean; // 不成の指し手か
  drop?: boolean;        // 持ち駒からの打ち
  comment?: string;      // * コメント
  timestamp?: string;    // ( 0:12/00:00:12) など
  rawTo?: string;        // 元の移動先表示 (例: "同")
}

interface VariationLine {
  startMoveNumber: number;
  moves: ParsedMove[];
  parent?: { line: VariationLine; anchorMoveCount: number };
  leadVariations: VariationLine[];
  isExpanded: boolean;
}

interface ParsedMove extends Move {
  variations: VariationLine[];
  areVariationsExpanded: boolean;
}

export interface MoveJumpRef {
  line: VariationLine;
  moveIndex: number;
  moveNumber: number;
}

export interface MoveNode {
  id: string;
  label: string;
  ply: number;
  parentId: string | null;
  childIds: string[];
  jumpRef: MoveJumpRef;
}

export interface MoveTree {
  rootId: string;
  nodes: Record<string, MoveNode>;
}

type ControlButtonKind = 'first' | 'prev' | 'next' | 'last' | 'playPause';

function resolveControlButtonLabelMode(mode?: ControlButtonLabelMode): ControlButtonLabelMode {
  return mode === 'icon-only' ? 'icon-only' : 'text-with-icon';
}

function getControlButtonText(
  mode: ControlButtonLabelMode,
  kind: ControlButtonKind,
  isPlaying = false,
): string {
  if (mode === 'icon-only') {
    if (kind === 'playPause') return isPlaying ? '⏸' : '▶';
    switch (kind) {
      case 'first': return '⏮';
      case 'prev': return '◀';
      case 'next': return '▶';
      case 'last': return '⏭';
      default: return '';
    }
  }

  if (kind === 'playPause') return isPlaying ? 'Pause ⏸' : 'Autoplay ▶';
  switch (kind) {
    case 'first': return 'First ⏮';
    case 'prev': return 'Back ◀';
    case 'next': return 'Forward ▶';
    case 'last': return 'Last ⏭';
    default: return '';
  }
}

const BOARD_SIZE = 9;
const DEFAULT_BOARD_WRAPPER_WIDTH = 560;
const MIN_BOARD_WRAPPER_WIDTH = 360;
const MAX_BOARD_WRAPPER_WIDTH = 1400;
const BOARD_WRAPPER_MIN_MARGIN = 8;
const BOARD_WRAPPER_COLUMN_GAP = 24;
const BOARD_WITH_COORDINATES_EXTRA_WIDTH = 12;
const HAND_COLUMN_WIDTH_RATIO = 1.8;

function resolveBoardWidthMode(mode?: BoardWidthMode): BoardWidthMode {
  return mode === 'manual' ? 'manual' : 'auto';
}

function resolveBoardWrapperWidth(width?: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_BOARD_WRAPPER_WIDTH;
  }
  return Math.max(MIN_BOARD_WRAPPER_WIDTH, Math.min(MAX_BOARD_WRAPPER_WIDTH, Math.round(width as number)));
}

function calcBoardCellSize(boardWrapperWidth: number): number {
  const variableColumns = BOARD_SIZE + 2 + HAND_COLUMN_WIDTH_RATIO * 2;
  const fixedWidth = BOARD_WITH_COORDINATES_EXTRA_WIDTH + BOARD_WRAPPER_COLUMN_GAP;
  const usableWidth = Math.max(0, boardWrapperWidth - fixedWidth);
  return Math.max(20, Math.floor(usableWidth / variableColumns));
}



const JP_NUM_FULL = '１２３４５６７８９';
const JP_NUM_KANJI = '一二三四五六七八九';
const BOARD_FILE_LABELS = Array.from(JP_NUM_FULL).reverse();
const BOARD_RANK_LABELS = Array.from(JP_NUM_KANJI);
function jpDigitToNum(ch: string): number {
  const fullIdx = JP_NUM_FULL.indexOf(ch);
  if (fullIdx >= 0) return fullIdx + 1;
  const kanjiIdx = JP_NUM_KANJI.indexOf(ch);
  if (kanjiIdx >= 0) return kanjiIdx + 1;
  const n = parseInt(ch, 10);
  if (!isNaN(n) && n>=1 && n<=9) return n;
  throw new Error('Invalid digit: '+ch);
}

function parseSquare(s: string): { f:number; r:number } {
  // 例: "２六" または "26"
  if (s.length < 2) throw new Error('square short');
  const f = jpDigitToNum(s[0]);
  const r = jpDigitToNum(s[1]);
  return { f, r };
}

export function initialBoard(): (Piece|null)[][] {
  // 9x9 [rank(1..9)][file(1..9)] as [r-1][f-1]
  // 段はKIF表記と同じ順序で、段1が後手側最上段、段9が先手側最下段
  const board:(Piece|null)[][] = Array.from({length:9},()=>Array(9).fill(null));
  const put = (f:number,r:number,kind:PieceKind, side:Side) => { board[r-1][f-1] = {kind, side}; };

  // --- 後手(W): 段1〜3 ---
  put(1,1,'香','W'); put(2,1,'桂','W'); put(3,1,'銀','W'); put(4,1,'金','W'); put(5,1,'王','W'); put(6,1,'金','W'); put(7,1,'銀','W'); put(8,1,'桂','W'); put(9,1,'香','W');
  put(8,2,'飛','W'); put(2,2,'角','W');
  for (let f=1; f<=9; f++) put(f,3,'歩','W');

  // --- 先手(B): 段7〜9 ---
  for (let f=1; f<=9; f++) put(f,7,'歩','B');
  put(2,8,'飛','B'); put(8,8,'角','B');
  put(1,9,'香','B'); put(2,9,'桂','B'); put(3,9,'銀','B'); put(4,9,'金','B'); put(5,9,'玉','B'); put(6,9,'金','B'); put(7,9,'銀','B'); put(8,9,'桂','B'); put(9,9,'香','B');
  return board;
}

export function promoteKind(kind: PieceKind): PieceKind {
  switch (kind) {
    case '歩': return 'と';
    case '香': return '成香';
    case '桂': return '成桂';
    case '銀': return '成銀';
    case '角': return '馬';
    case '飛': return '龍';
    default: return kind;
  }
}

export function demoteKind(kind: PieceKind): PieceKind {
  switch (kind) {
    case 'と': return '歩';
    case '成香': return '香';
    case '成桂': return '桂';
    case '成銀': return '銀';
    case '馬': return '角';
    case '龍': return '飛';
    default: return kind;
  }
}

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

  let baseKind: PieceKind | undefined;
  switch (working) {
    case '歩':
    case '香':
    case '桂':
    case '銀':
    case '金':
    case '角':
    case '飛':
    case '玉':
    case '王':
    case 'と':
    case '成香':
    case '成桂':
    case '成銀':
    case '馬':
    case '龍':
      baseKind = working as PieceKind;
      break;
    default:
      return null;
  }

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

const HAND_PIECE_ORDER: PieceKind[] = ['飛','角','金','銀','桂','香','歩','玉','王'];

const PROMOTED_KINDS = new Set<PieceKind>(['と', '成香', '成桂', '成銀', '馬', '龍']);

function isPromotedKind(kind: PieceKind): boolean {
  return PROMOTED_KINDS.has(kind);
}

type Hands = Record<Side, PieceKind[]>;

interface ParsedSource {
  header: Record<string, string>;
  root: VariationLine;
  initialBoard: (Piece | null)[][];
  initialHands: Hands;
}

// Very small KIF move parser for lines like:
// "   1 ２六歩(27)( 0:12/00:00:12)" or with comments lines starting with '*'
export function parseKif(text: string): { header: Record<string,string>, root: VariationLine } {
  const header: Record<string,string> = {};
  const root: VariationLine = { startMoveNumber: 1, moves: [], leadVariations: [], isExpanded: true };
  interface ParseContext { line: VariationLine; prevMove?: ParsedMove; }
  const rootContext: ParseContext = { line: root };
  const contextStack: ParseContext[] = [rootContext];

  const lines = text.split(/\r?\n/);
  const piecePattern = '((?:成香|成桂|成銀|馬|龍|と|歩|香|桂|銀|金|角|飛|玉|王)(?:右|左|直|上|引|寄)*(?:成|不成)?)';
  const moveRe = new RegExp(`^\\s*(\\d+)\\s+((?:同(?:\\s|\\u3000)?)|[${JP_NUM_FULL}1-9${JP_NUM_KANJI}]{2})${piecePattern}(打?)(?:\\((\\d{2})\\))?(?:\\(([^\\)]*)\\))?`);
  const variationRe = /^変化：(\d+)手/;

  for (const raw of lines) {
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
      };
      if (anchorMove) {
        anchorMove.variations.push(variationLine);
      } else {
        anchorContext.line.leadVariations.push(variationLine);
      }
      contextStack.push({ line: variationLine, prevMove: anchorMove });
      continue;
    }

    if (trimmed.includes('：')) {
      const [k, v] = trimmed.split('：');
      if (k && v) header[k.trim()] = v.trim();
      continue;
    }

    if (trimmed.startsWith('*')) {
      const ctx = contextStack[contextStack.length - 1];
      if (ctx.prevMove) {
        ctx.prevMove.comment = (ctx.prevMove.comment ? ctx.prevMove.comment + '\n' : '') + trimmed.slice(1).trim();
      }
      continue;
    }

    const m = line.match(moveRe);
    if (m) {
      const ctx = contextStack[contextStack.length - 1];
      const n = parseInt(m[1], 10);
      const toToken = m[2].replace(/[\s\u3000]/g, '');
      let to: { f: number; r: number } | undefined;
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
      let from: { f: number; r: number } | undefined;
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
      };
      ctx.line.moves.push(mv);
      ctx.prevMove = mv;
    }
  }
  return { header, root };
}

const SFEN_PIECE_KIND: Record<string, PieceKind> = {
  p: '歩', l: '香', n: '桂', s: '銀', g: '金', b: '角', r: '飛', k: '玉',
};

const JAPANESE_KIND_MAP: Record<string, PieceKind> = {
  歩: '歩', 香: '香', 桂: '桂', 銀: '銀', 金: '金', 角: '角', 飛: '飛', 玉: '玉', 王: '王',
  と: 'と', 馬: '馬', 龍: '龍', 竜: '龍', 成香: '成香', 成桂: '成桂', 成銀: '成銀',
};

function cloneBoard(board: (Piece | null)[][]): (Piece | null)[][] {
  return board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}

function parseSfenBoard(boardToken: string): (Piece | null)[][] {
  const board = Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
  const ranks = boardToken.split('/');
  if (ranks.length !== BOARD_SIZE) throw new Error('Invalid SFEN board ranks.');

  ranks.forEach((rankToken, rankIdx) => {
    let fileIdx = 0;
    let promoted = false;
    for (const ch of rankToken) {
      if (ch === '+') {
        promoted = true;
        continue;
      }
      if (/\d/.test(ch)) {
        fileIdx += parseInt(ch, 10);
        promoted = false;
        continue;
      }
      const base = SFEN_PIECE_KIND[ch.toLowerCase()];
      if (!base) throw new Error(`Invalid SFEN piece: ${ch}`);
      if (fileIdx >= BOARD_SIZE) throw new Error('Invalid SFEN board width.');
      const side: Side = ch === ch.toUpperCase() ? 'B' : 'W';
      const kind = promoted ? promoteKind(base) : base;
      board[rankIdx][BOARD_SIZE - 1 - fileIdx] = { side, kind };
      fileIdx += 1;
      promoted = false;
    }
    if (fileIdx !== BOARD_SIZE) throw new Error('Invalid SFEN board width.');
  });

  return board;
}

function parseSfenHands(handToken: string): Hands {
  const hands: Hands = { B: [], W: [] };
  if (handToken === '-') return hands;
  const re = /(\d+)?([A-Za-z])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(handToken)) !== null) {
    const count = m[1] ? parseInt(m[1], 10) : 1;
    const pieceChar = m[2];
    const base = SFEN_PIECE_KIND[pieceChar.toLowerCase()];
    if (!base) continue;
    const side: Side = pieceChar === pieceChar.toUpperCase() ? 'B' : 'W';
    for (let i = 0; i < count; i++) hands[side].push(base);
  }
  return hands;
}

function parseSfenSource(text: string): ParsedSource {
  const tokens = text.trim().split(/\s+/);
  if (tokens.length < 3) throw new Error('SFEN requires board / turn / hand tokens.');
  const board = parseSfenBoard(tokens[0]);
  const hands = parseSfenHands(tokens[2]);
  const turn = tokens[1] === 'w' ? '後手番' : '先手番';
  return {
    header: { 形式: 'SFEN', 手番: turn },
    root: { startMoveNumber: 1, moves: [], leadVariations: [], isExpanded: true },
    initialBoard: board,
    initialHands: hands,
  };
}

function parseBodHands(line: string): PieceKind[] {
  const idx = line.indexOf('：');
  if (idx < 0) return [];
  const content = line.slice(idx + 1).trim();
  if (!content || content === 'なし') return [];
  return content.split(/[\s　]+/).map((token) => JAPANESE_KIND_MAP[token]).filter((v): v is PieceKind => Boolean(v));
}

function parseBodRowTokens(rowContent: string): string[] | null {
  const normalized = rowContent.replace(/[ 　]/g, '');
  if (!normalized) return null;

  const tokenRe = /(v?(?:成香|成桂|成銀|[歩香桂銀金角飛玉王と馬龍竜])|・)/g;
  const tokens = normalized.match(tokenRe);
  if (!tokens || tokens.length !== BOARD_SIZE) return null;
  if (tokens.join('') !== normalized) return null;
  return tokens;
}

function parseBodSource(text: string): ParsedSource {
  const board = Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
  const hands: Hands = { B: [], W: [] };
  const header: Record<string, string> = { 形式: 'BOD' };
  const lines = text.split(/\r?\n/);
  let boardRank = 1;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('先手の持駒')) {
      hands.B = parseBodHands(trimmed);
      continue;
    }
    if (trimmed.startsWith('後手の持駒')) {
      hands.W = parseBodHands(trimmed);
      continue;
    }
    if (trimmed === '先手番' || trimmed === '後手番') {
      header['手番'] = trimmed;
      continue;
    }
    if (!trimmed.includes('|') || boardRank > BOARD_SIZE) continue;
    const cells = line.match(/\|([^|]+)\|/);
    if (!cells) continue;
    const tokens = parseBodRowTokens(cells[1]);
    if (!tokens) continue;
    for (let f = 1; f <= BOARD_SIZE; f++) {
      const token = tokens[f - 1];
      if (!token || token === '・') continue;
      const side: Side = token.startsWith('v') ? 'W' : 'B';
      const rawKind = token.replace(/^v/, '');
      const kind = JAPANESE_KIND_MAP[rawKind] ?? (rawKind as PieceKind);
      if (!kind) continue;
      board[boardRank - 1][BOARD_SIZE - f] = { side, kind };
    }
    boardRank += 1;
  }
  return {
    header,
    root: { startMoveNumber: 1, moves: [], leadVariations: [], isExpanded: true },
    initialBoard: board,
    initialHands: hands,
  };
}

function parseCsaSquare(square: string): { f: number; r: number } {
  return { f: parseInt(square[0], 10), r: parseInt(square[1], 10) };
}

function parseCsaPieceKind(raw: string): PieceKind | null {
  switch (raw) {
    case 'FU': return '歩';
    case 'KY': return '香';
    case 'KE': return '桂';
    case 'GI': return '銀';
    case 'KI': return '金';
    case 'KA': return '角';
    case 'HI': return '飛';
    case 'OU': return '玉';
    case 'TO': return 'と';
    case 'NY': return '成香';
    case 'NK': return '成桂';
    case 'NG': return '成銀';
    case 'UM': return '馬';
    case 'RY': return '龍';
    default: return null;
  }
}

function parseCsaSource(text: string): ParsedSource {
  const board = Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
  const hands: Hands = { B: [], W: [] };
  const header: Record<string, string> = { 形式: 'CSA' };
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    if (/^P[1-9]/.test(line)) {
      const rank = parseInt(line[1], 10);
      const row = line.slice(2);
      for (let i = 0; i < BOARD_SIZE; i++) {
        const token = row.slice(i * 3, i * 3 + 3);
        if (token.length < 3 || token === ' * ') continue;
        const side: Side = token[0] === '+' ? 'B' : 'W';
        const kind = parseCsaPieceKind(token.slice(1));
        if (!kind) continue;
        board[rank - 1][BOARD_SIZE - 1 - i] = { side, kind };
      }
      continue;
    }
    if (/^P[+-]/.test(line)) {
      const side: Side = line[1] === '+' ? 'B' : 'W';
      const entries = line.slice(2).match(/\d{2}[A-Z]{2}/g) ?? [];
      for (const entry of entries) {
        const square = entry.slice(0, 2);
        const kind = parseCsaPieceKind(entry.slice(2));
        if (!kind) continue;
        if (square === '00') {
          hands[side].push(demoteKind(kind));
        } else {
          const { f, r } = parseCsaSquare(square);
          board[r - 1][BOARD_SIZE - f] = { side, kind };
        }
      }
      continue;
    }
    if (line === '+' || line === '-') {
      header['手番'] = line === '+' ? '先手番' : '後手番';
    }
  }
  return {
    header,
    root: { startMoveNumber: 1, moves: [], leadVariations: [], isExpanded: true },
    initialBoard: board,
    initialHands: hands,
  };
}

function parseSource(text: string, format?: 'kif' | 'sfen' | 'bod' | 'csa'): ParsedSource {
  if (format === 'sfen') return parseSfenSource(text);
  if (format === 'bod') return parseBodSource(text);
  if (format === 'csa') return parseCsaSource(text);
  const { header, root } = parseKif(text);
  return { header, root, initialBoard: initialBoard(), initialHands: { B: [], W: [] } };
}

function numToFullWidth(n: number): string {
  if (n >= 1 && n <= 9) {
    return JP_NUM_FULL[n - 1];
  }
  return n.toString();
}

function squareToText(square: { f: number; r: number }): string {
  return `${numToFullWidth(square.f)}${numToFullWidth(square.r)}`;
}

function formatMoveLabel(mv: Move): string {
  const squareText = mv.rawTo === '同' ? '同' : squareToText(mv.to);
  const kindText = mv.rawKind ?? mv.kind ?? '';
  const dropText = mv.drop ? '打' : '';
  const fromText = !mv.drop && mv.from ? `(${mv.from.f}${mv.from.r})` : '';
  return `${squareText}${kindText}${dropText}${fromText}`;
}

export function buildMoveTree(root: VariationLine): MoveTree {
  const nodes: Record<string, MoveNode> = {};
  let counter = 0;

  const createNode = (node: Omit<MoveNode, 'id'>): string => {
    const id = `move-node-${counter++}`;
    nodes[id] = { ...node, id };
    return id;
  };

  const buildLineNodes = (line: VariationLine, parentId: string): string | null => {
    const moveNodeIds = line.moves.map((mv, idx) => {
      const id = createNode({
        label: formatMoveLabel(mv),
        ply: mv.n,
        parentId: idx === 0 ? parentId : null,
        childIds: [],
        jumpRef: {
          line,
          moveIndex: idx,
          moveNumber: mv.n,
        },
      });
      return id;
    });

    for (let i = 0; i < moveNodeIds.length; i++) {
      const nodeId = moveNodeIds[i];
      if (i === 0) {
        nodes[nodeId].parentId = parentId;
      } else {
        const parentMoveId = moveNodeIds[i - 1];
        nodes[nodeId].parentId = parentMoveId;
        nodes[parentMoveId].childIds.push(nodeId);
      }
    }

    for (let i = 0; i < line.moves.length; i++) {
      const mv = line.moves[i];
      const nodeId = moveNodeIds[i];
      for (const variation of mv.variations) {
        const variationRoot = buildLineNodes(variation, nodeId);
        if (variationRoot) {
          nodes[nodeId].childIds.push(variationRoot);
        }
      }
    }

    for (const leadVariation of line.leadVariations) {
      const variationRoot = buildLineNodes(leadVariation, parentId);
      if (variationRoot) {
        nodes[parentId].childIds.push(variationRoot);
      }
    }

    return moveNodeIds[0] ?? null;
  };

  const rootId = createNode({
    label: '開始局面',
    ply: 0,
    parentId: null,
    childIds: [],
    jumpRef: {
      line: root,
      moveIndex: -1,
      moveNumber: 0,
    },
  });

  const mainRoot = buildLineNodes(root, rootId);
  if (mainRoot) {
    nodes[rootId].childIds.push(mainRoot);
  }

  return { rootId, nodes };
}

export function renderKif(
  src: string,
  el: HTMLElement,
  ctx?: RenderContextLike,
  options?: RenderKifOptions,
): void {
  const container = el.createDiv({ cls: 'shogi-kif' });
  container.tabIndex = 0;
  container.setAttr('role', 'region');
  container.setAttr('aria-label', 'Shogi KIF viewer');
  const renderChild = options?.createRenderChild ? options.createRenderChild(container) : {
    registerInterval: () => {},
    register: () => {},
    registerDomEvent: () => {},
  };
  if (ctx && options?.createRenderChild) {
    ctx.addChild(renderChild);
  }
    const startMoveMatch = src.match(/^[\t ]*(?:[#;]|\/\/)?[\t ]*(?:start(?:-?move)?|開始手(?:数)?|表示開始手(?:数)?|初期表示手(?:数)?)[\t ]*(?:[:：=])[\t ]*(\d+)/im);
    const requestedInitialMove = startMoveMatch ? parseInt(startMoveMatch[1], 10) : undefined;
    const { header, root, initialBoard: parsedInitialBoard, initialHands: parsedInitialHands } = parseSource(src, options?.sourceFormat);

    const createInitialHands = (): Hands => ({ B: [...parsedInitialHands.B], W: [...parsedInitialHands.W] });
    let board = cloneBoard(parsedInitialBoard);
    let hands: Hands = createInitialHands();
    let lastFrom: { f: number; r: number } | undefined;
    let lastTo: { f: number; r: number } | undefined;
    let latestMove: ParsedMove | undefined;

    let currentLine: VariationLine = root;
    let currentMoveIdx = 0;
    const lineState = new WeakMap<VariationLine, number>();

    const viewerRoot = container.createDiv({ cls: 'viewer-root' });
    const boardSection = viewerRoot.createDiv({ cls: 'board-section' });
    const controlButtonLabelMode = resolveControlButtonLabelMode(options?.controlButtonLabelMode);

    // A single position (sfen/bod/csa, or a KIF with no moves) has nothing to
    // navigate, so the move controls and the variation tree stay unrendered.
    const hasMoves = hasAnyMoves(root);

    let btnPlayPause: HTMLButtonElement | null = null;
    let startMoveControls: HTMLDivElement | null = null;
    let startMoveInput: HTMLInputElement | null = null;
    let startMoveFeedback: HTMLSpanElement | null = null;

    if (hasMoves) {
      const toolbar = boardSection.createDiv({ cls: 'toolbar' });
      const btnFirst = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'first'),
        attr: {
          type: 'button',
          'aria-label': 'Go to the first move (home)',
          title: 'Go to the first move (home)',
        },
      });
      const btnPrev = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'prev'),
        attr: {
          type: 'button',
          'aria-label': 'Step back one move (arrrow-left)',
          title: 'Step back one move (arrrow-left)',
        },
      });
      const btnNext = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'next'),
        attr: {
          type: 'button',
          'aria-label': 'Step forward one move (arrow-right)',
          title: 'Step forward one move (arrow-right)',
        },
      });
      const btnLast = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'last'),
        attr: {
          type: 'button',
          'aria-label': 'Go to the final move (end)',
          title: 'Go to the final move (end)',
        },
      });
      btnPlayPause = toolbar.createEl('button', {
        text: getControlButtonText(controlButtonLabelMode, 'playPause'),
        attr: {
          type: 'button',
          'aria-label': 'Autoplay (space)',
          title: 'Autoplay (space)',
        },
      });

      startMoveControls = toolbar.createDiv({ cls: 'start-move-control' });
      startMoveControls.createSpan({ cls: 'start-move-label', text: 'Jump to move:' });
      startMoveInput = startMoveControls.createEl('input', {
        cls: 'start-move-input',
        attr: {
          type: 'number',
          min: '0',
          step: '1',
          placeholder: 'Move #',
          inputmode: 'numeric',
        },
      });
      const startMoveApply = startMoveControls.createEl('button', {
        cls: 'start-move-apply',
        text: 'Jump!',
        attr: { type: 'button' },
      });
      startMoveFeedback = startMoveControls.createSpan({ cls: 'start-move-feedback' });

      btnFirst.onclick = () => {
        stopAutoplay();
        applyCurrent(0);
        updateVariationUI();
      };
      btnPrev.onclick = () => {
        stopAutoplay();
        applyCurrent(Math.max(0, currentMoveIdx - 1));
        updateVariationUI();
      };
      btnNext.onclick = () => {
        stopAutoplay();
        applyCurrent(Math.min(currentLine.moves.length, currentMoveIdx + 1));
        updateVariationUI();
      };
      btnLast.onclick = () => {
        stopAutoplay();
        applyCurrent(currentLine.moves.length);
        updateVariationUI();
      };
      btnPlayPause.onclick = () => {
        toggleAutoplay();
      };

      startMoveApply.onclick = (event) => {
        event.preventDefault();
        handleStartMoveApply();
      };
      startMoveInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          handleStartMoveApply();
        }
      });
    }


    const AUTOPLAY_INTERVAL_MS = 1500;
    let isPlaying = false;
    let autoPlayIntervalId: number | null = null;

    function updatePlayButton() {
      if (!btnPlayPause) return;
      btnPlayPause.setText(getControlButtonText(controlButtonLabelMode, 'playPause', isPlaying));
      if (isPlaying) {
        btnPlayPause.setAttr('aria-label', 'Pause (Space)');
        btnPlayPause.setAttr('title', 'Pause (Space)');
        btnPlayPause.setAttr('aria-pressed', 'true');
      } else {
        btnPlayPause.setAttr('aria-label', 'Autoplay (Space)');
        btnPlayPause.setAttr('title', 'Autoplay (Space)');
        btnPlayPause.setAttr('aria-pressed', 'false');
      }
    }

    function stopAutoplay() {
      if (autoPlayIntervalId !== null) {
        window.clearInterval(autoPlayIntervalId);
        autoPlayIntervalId = null;
      }
      if (isPlaying) {
        isPlaying = false;
        updatePlayButton();
      }
    }

    const startAutoplay = () => {
      if (isPlaying || !hasMoves) return;
      isPlaying = true;
      const id = window.setInterval(() => {
        if (currentMoveIdx >= currentLine.moves.length) {
          stopAutoplay();
          return;
        }
        applyCurrent(Math.min(currentLine.moves.length, currentMoveIdx + 1));
        updateVariationUI();
      }, AUTOPLAY_INTERVAL_MS);
      autoPlayIntervalId = id;
      renderChild.registerInterval(id);
      updatePlayButton();
    };

    function toggleAutoplay() {
      if (isPlaying) {
        stopAutoplay();
      } else {
        startAutoplay();
      }
    }

    const layout = boardSection.createDiv({ cls: 'board-layout' });
    const boardArea = layout.createDiv({ cls: 'board-area' });
    const boardWrapper = boardArea.createDiv({ cls: 'board-wrapper' });
    const boardWidthMode = resolveBoardWidthMode(options?.boardWidthMode);
    const manualBoardWrapperWidth = resolveBoardWrapperWidth(options?.boardWrapperWidth);

    const applyBoardWrapperWidth = () => {
      let targetWidth = manualBoardWrapperWidth;
      if (boardWidthMode === 'auto') {
        const containerRect = container.getBoundingClientRect();
        const containerWidth = container.clientWidth || containerRect.width;
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
        const basisLength = Math.min(containerWidth, viewportHeight);
        targetWidth = Math.max(
          MIN_BOARD_WRAPPER_WIDTH,
          Math.min(MAX_BOARD_WRAPPER_WIDTH, Math.floor(basisLength - BOARD_WRAPPER_MIN_MARGIN * 2)),
        );
      }
      const cellSize = calcBoardCellSize(targetWidth);
      boardWrapper.style.setProperty('--shogi-cell-size', `${cellSize}px`);
      boardWrapper.style.setProperty('--shogi-hand-column-width', `${Math.round(cellSize * HAND_COLUMN_WIDTH_RATIO)}px`);
      boardWrapper.style.setProperty('--shogi-board-wrapper-width', `${targetWidth}px`);
    };

    applyBoardWrapperWidth();

    const handOpponent = boardWrapper.createDiv({ cls: 'hands hands-opponent' });
    const boardWithCoordinates = boardWrapper.createDiv({ cls: 'board-with-coordinates' });
    const handPlayer = boardWrapper.createDiv({ cls: 'hands hands-player' });
    const handDisplays: Record<Side, HTMLElement> = { W: handOpponent, B: handPlayer };
    let boardHost: HTMLDivElement;
    const meta = boardArea.createDiv({ cls: 'meta' });

    let treeViewport: HTMLDivElement | null = null;
    let treeInner: HTMLDivElement | null = null;
    let treeSvg: SVGSVGElement | null = null;
    if (hasMoves) {
      treeViewport = viewerRoot.createDiv({ cls: 'tree-viewport' });
      treeInner = treeViewport.createDiv({ cls: 'tree-inner' });
      treeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      treeSvg.setAttribute('class', 'variation-tree-svg');
      treeSvg.style.userSelect = 'none';
      treeViewport.style.userSelect = 'none';
      treeInner.appendChild(treeSvg);
    }

    const commentsContainer = viewerRoot.createDiv({ cls: 'comments-container' });
    const commentsDiv = commentsContainer.createDiv({ cls: 'meta comments' });

    let activeTree: MoveTree | null = null;
    if (boardWidthMode === 'auto') {
      const handleViewportResize = () => {
        applyBoardWrapperWidth();
      };
      if (typeof ResizeObserver !== 'undefined') {
        const resizeObserver = new ResizeObserver(handleViewportResize);
        resizeObserver.observe(container);
        renderChild.register(() => resizeObserver.disconnect());
      }
      renderChild.registerDomEvent(window, 'resize', handleViewportResize);
      const visualViewport = window.visualViewport;
      if (visualViewport) {
        renderChild.registerDomEvent(visualViewport, 'resize', handleViewportResize);
        renderChild.registerDomEvent(visualViewport, 'scroll', handleViewportResize);
      }
    }

    if (treeSvg) {
      renderChild.registerDomEvent(treeSvg, 'click', (event: MouseEvent) => {
        const target = event.target instanceof Element ? event.target : null;
        const nodeEl = target?.closest('[data-node-id]');
        if (!nodeEl || !activeTree) return;
        const nodeId = nodeEl.getAttribute('data-node-id');
        if (!nodeId) return;
        const node = activeTree.nodes[nodeId];
        if (!node) return;
        jumpTo(node.jumpRef.line, node.jumpRef.moveIndex);
      });
    }

    function gatherMoves(line: VariationLine, upto: number): ParsedMove[] {
      const count = Math.max(0, Math.min(upto, line.moves.length));
      const prefix = line.moves.slice(0, count);
      if (!line.parent) {
        return prefix;
      }
      const parentCount = Math.max(
        0,
        Math.min(line.parent.anchorMoveCount, line.parent.line.moves.length)
      );
      const parentSeq = gatherMoves(line.parent.line, parentCount);
      return parentSeq.concat(prefix);
    }

    function renderBoard() {
      const sharedTime = header['持ち時間'];

      const renderPlayerInfo = (container: HTMLElement, side: Side): boolean => {
        const nameKey = side === 'B' ? '先手' : '後手';
        const name = header[nameKey];
        const timeKeys =
          side === 'B'
            ? ['先手持ち時間', '先手持時間']
            : ['後手持ち時間', '後手持時間'];
        let time: string | undefined;
        for (const key of timeKeys) {
          const value = header[key];
          if (value) {
            time = value;
            break;
          }
        }
        if (!time && side === 'B' && sharedTime) {
          time = sharedTime;
        }
        if (name) {
          container.createSpan({ cls: 'player-name', text: name });
        }
        if (time) {
          container.createSpan({ cls: 'player-time', text: time });
        }
        return container.childElementCount > 0;
      };

      const addFileLabels = (container: HTMLElement) => {
        for (const label of BOARD_FILE_LABELS) {
          container.createSpan({ cls: 'board-coordinate board-coordinate-file', text: label });
        }
      };

      const addRankLabels = (container: HTMLElement) => {
        for (const label of BOARD_RANK_LABELS) {
          container.createSpan({ cls: 'board-coordinate board-coordinate-rank', text: label });
        }
      };

      boardWithCoordinates.empty();

      const goteInfo = boardWithCoordinates.createDiv({ cls: 'player-info player-info-opponent' });
      if (!renderPlayerInfo(goteInfo, 'W')) {
        goteInfo.remove();
      }

      const filesTop = boardWithCoordinates.createDiv({ cls: 'board-files board-files-top' });
      addFileLabels(filesTop);

      const middle = boardWithCoordinates.createDiv({ cls: 'board-middle' });
      const ranksLeft = middle.createDiv({ cls: 'board-ranks board-ranks-left' });
      addRankLabels(ranksLeft);

      boardHost = middle.createDiv({ cls: 'board' });

      const ranksRight = middle.createDiv({ cls: 'board-ranks board-ranks-right' });
      addRankLabels(ranksRight);

      const filesBottom = boardWithCoordinates.createDiv({ cls: 'board-files board-files-bottom' });
      addFileLabels(filesBottom);

      const senteInfo = boardWithCoordinates.createDiv({ cls: 'player-info player-info-player' });
      if (!renderPlayerInfo(senteInfo, 'B')) {
        senteInfo.remove();
      }

      for (let r = 1; r <= 9; r++) {
        for (let f = 9; f >= 1; f--) {
          const cell = boardHost.createDiv({ cls: 'cell' });
          const piece = board[r - 1][f - 1];
          if (piece) {
            const pieceEl = cell.createSpan({ cls: 'piece', text: piece.kind });
            if (piece.side === 'W') {
              pieceEl.addClass('piece-opponent');
            } else {
              pieceEl.addClass('piece-player');
            }
            if (isPromotedKind(piece.kind)) {
              pieceEl.addClass('piece-promoted');
            }
          }
          if (lastTo && lastTo.f === f && lastTo.r === r) cell.addClass('highlight-to');
          if (lastFrom && lastFrom.f === f && lastFrom.r === r) cell.addClass('highlight-from');
        }
      }
    }

    function renderHands() {
      const sides: Side[] = ['W', 'B'];
      for (const side of sides) {
        const div = handDisplays[side];
        div.empty();
        const pieces = hands[side];
        if (!pieces.length) {
          const empty = div.createSpan({ cls: 'hands-empty', text: 'なし' });
          if (side === 'W') empty.addClass('hand-piece-opponent');
          continue;
        }
        const counts = new Map<PieceKind, number>();
        for (const k of pieces) {
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
        for (const kind of HAND_PIECE_ORDER) {
          const cnt = counts.get(kind);
          if (!cnt) continue;
          const span = div.createSpan({
            cls: 'hand-piece',
            text: cnt > 1 ? `${kind}${cnt}` : kind,
          });
          if (side === 'W') span.addClass('hand-piece-opponent');
          counts.delete(kind);
        }
        for (const [kind, cnt] of counts) {
          const span = div.createSpan({
            cls: 'hand-piece',
            text: cnt > 1 ? `${kind}${cnt}` : kind,
          });
          if (side === 'W') span.addClass('hand-piece-opponent');
        }
      }
    }

    function updateMeta() {
      const info = [
        header['棋戦'] ? `棋戦: ${header['棋戦']}` : undefined,
        header['戦型'] ? `戦型: ${header['戦型']}` : undefined,
        latestMove?.timestamp ? `消費時間: ${latestMove.timestamp}` : undefined,
      ]
        .filter(Boolean)
        .join(' / ');
      meta.setText(info);
    }

    function updateComments() {
      commentsDiv.empty();
      if (latestMove?.comment) {
        const pre = commentsDiv.createEl('pre');
        pre.textContent = latestMove.comment;
      }
    }

    function jumpTo(line: VariationLine, moveIndex: number) {
      stopAutoplay();
      lineState.set(currentLine, currentMoveIdx);
      currentLine = line;
      const targetCount = Math.max(0, Math.min(moveIndex + 1, currentLine.moves.length));
      applyCurrent(targetCount);
      updateVariationUI();
    }

    function findMoveByNumber(
      line: VariationLine,
      moveNumber: number,
    ): { line: VariationLine; moveIndex: number } | null {
      const idx = line.moves.findIndex((mv) => mv.n === moveNumber);
      if (idx >= 0) {
        return { line, moveIndex: idx };
      }
      for (const mv of line.moves) {
        for (const variation of mv.variations) {
          const found = findMoveByNumber(variation, moveNumber);
          if (found) {
            return found;
          }
        }
      }
      for (const variation of line.leadVariations) {
        const found = findMoveByNumber(variation, moveNumber);
        if (found) {
          return found;
        }
      }
      return null;
    }

    function goToMoveNumber(moveNumber: number): boolean {
      if (!Number.isFinite(moveNumber) || moveNumber < 0) {
        return false;
      }
      stopAutoplay();
      if (moveNumber === 0) {
        applyCurrent(0);
        updateVariationUI();
        return true;
      }
      const found = findMoveByNumber(root, moveNumber);
      if (!found) {
        return false;
      }
      if (found.line === currentLine) {
        const target = Math.max(0, Math.min(found.moveIndex + 1, currentLine.moves.length));
        applyCurrent(target);
        updateVariationUI();
      } else {
        jumpTo(found.line, found.moveIndex);
      }
      return true;
    }

    function hasAnyMoves(line: VariationLine): boolean {
      if (line.moves.length > 0) {
        return true;
      }
      for (const lead of line.leadVariations) {
        if (hasAnyMoves(lead)) {
          return true;
        }
      }
      return false;
    }

    function renderMoveTree() {
      if (!treeSvg || !treeInner || !treeViewport) {
        activeTree = null;
        return;
      }

      while (treeSvg.firstChild) {
        treeSvg.removeChild(treeSvg.firstChild);
      }

      const tree = buildMoveTree(root);
      activeTree = tree;
      const executedMoves = new Set(gatherMoves(currentLine, currentMoveIdx));
      const activeLineRanges = new Map<VariationLine, number | null>();
      let pointer: VariationLine | undefined = currentLine;
      let limit: number | null = null;
      while (pointer) {
        activeLineRanges.set(pointer, limit);
        const parentLink: VariationLine['parent'] = pointer.parent;
        if (!parentLink) break;
        limit = Math.max(parentLink.anchorMoveCount - 1, -1);
        pointer = parentLink.line;
      }

      const NODE_WIDTH = 140;
      const NODE_HEIGHT = 32;
      const H_GAP = 56;
      const V_GAP = 24;
      const PADDING = 24;
      const positions: Record<string, { x: number; y: number; depth: number }> = {};
      let maxDepth = 0;

      const layoutNode = (nodeId: string, depth: number, yStart: number): number => {
        const node = tree.nodes[nodeId];
        maxDepth = Math.max(maxDepth, depth);
        positions[nodeId] = { x: depth * (NODE_WIDTH + H_GAP), y: yStart, depth };
        if (!node.childIds.length) {
          return yStart + NODE_HEIGHT + V_GAP;
        }
        const [mainChild, ...branchChildren] = node.childIds;
        let cursor = layoutNode(mainChild, depth + 1, yStart);
        for (const childId of branchChildren) {
          cursor = layoutNode(childId, depth + 1, cursor);
        }
        return Math.max(cursor, yStart + NODE_HEIGHT + V_GAP);
      };

      const layoutEnd = layoutNode(tree.rootId, 0, 0);

      const totalHeight = Math.max(layoutEnd - V_GAP, NODE_HEIGHT);
      const totalWidth = maxDepth * (NODE_WIDTH + H_GAP) + NODE_WIDTH;
      const svgWidth = totalWidth + PADDING * 2;
      const svgHeight = totalHeight + PADDING * 2;
      treeSvg.setAttribute('width', String(svgWidth));
      treeSvg.setAttribute('height', String(svgHeight));
      treeInner.style.width = `${svgWidth}px`;
      treeInner.style.height = `${svgHeight}px`;

      const edgeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      edgeGroup.setAttribute('class', 'tree-edges');
      edgeGroup.setAttribute('transform', `translate(${PADDING}, ${PADDING})`);

      for (const node of Object.values(tree.nodes)) {
        if (!node.parentId) continue;
        const parentPos = positions[node.parentId];
        const childPos = positions[node.id];
        if (!parentPos || !childPos) continue;
        const startX = parentPos.x + NODE_WIDTH;
        const startY = parentPos.y + NODE_HEIGHT / 2;
        const endX = childPos.x;
        const endY = childPos.y + NODE_HEIGHT / 2;
        const midX = startX + H_GAP / 2;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute(
          'd',
          `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`,
        );
        path.setAttribute('class', 'tree-edge');
        edgeGroup.appendChild(path);
      }

      const nodeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      nodeGroup.setAttribute('class', 'tree-nodes');
      nodeGroup.setAttribute('transform', `translate(${PADDING}, ${PADDING})`);

      for (const node of Object.values(tree.nodes)) {
        const pos = positions[node.id];
        if (!pos) continue;
        const isDone =
          node.jumpRef.moveIndex >= 0 &&
          executedMoves.has(node.jumpRef.line.moves[node.jumpRef.moveIndex]);
        const isCurrent =
          latestMove !== undefined &&
          node.jumpRef.moveIndex >= 0 &&
          node.jumpRef.line.moves[node.jumpRef.moveIndex] === latestMove;
        const activeLimit = activeLineRanges.get(node.jumpRef.line);
        const isActiveLine =
          activeLimit !== undefined &&
          (node.jumpRef.moveIndex < 0 ||
            activeLimit === null ||
            node.jumpRef.moveIndex <= activeLimit);
        const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        group.setAttribute('class', 'tree-node');
        if (isDone) group.classList.add('is-done');
        if (isCurrent) group.classList.add('is-current');
        if (isActiveLine) group.classList.add('is-active-line');
        group.setAttribute('data-node-id', node.id);
        group.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);

        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('class', 'tree-node-rect');
        rect.setAttribute('width', String(NODE_WIDTH));
        rect.setAttribute('height', String(NODE_HEIGHT));
        rect.setAttribute('rx', '6');
        rect.setAttribute('ry', '6');
        group.appendChild(rect);

        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('class', 'tree-node-text');
        text.setAttribute('x', String(NODE_WIDTH / 2));
        text.setAttribute('y', String(NODE_HEIGHT / 2));
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'middle');
        const label =
          node.ply === 0
            ? '開始局面'
            : `${node.ply}${node.ply % 2 === 1 ? '▲' : '△'}${node.label}`;
        text.textContent = label;
        group.appendChild(text);

        nodeGroup.appendChild(group);
      }

      treeSvg.appendChild(edgeGroup);
      treeSvg.appendChild(nodeGroup);

      const currentNode = Object.values(tree.nodes).find((node) => {
        if (!latestMove) return node.ply === 0 && currentMoveIdx === 0;
        return (
          node.jumpRef.moveIndex >= 0 &&
          node.jumpRef.line.moves[node.jumpRef.moveIndex] === latestMove
        );
      });
      if (currentNode) {
        const pos = positions[currentNode.id];
        if (pos) {
          const margin = 40;
          const viewLeft = treeViewport.scrollLeft;
          const viewTop = treeViewport.scrollTop;
          const viewRight = viewLeft + treeViewport.clientWidth;
          const viewBottom = viewTop + treeViewport.clientHeight;
          const nodeLeft = pos.x + PADDING;
          const nodeRight = nodeLeft + NODE_WIDTH;
          const nodeTop = pos.y + PADDING;
          const nodeBottom = nodeTop + NODE_HEIGHT;
          let targetLeft: number | null = null;
          let targetTop: number | null = null;
          if (nodeLeft - margin < viewLeft) {
            targetLeft = Math.max(nodeLeft - margin, 0);
          } else if (nodeRight + margin > viewRight) {
            const maxLeft = Math.max(treeViewport.scrollWidth - treeViewport.clientWidth, 0);
            targetLeft = Math.min(nodeRight + margin - treeViewport.clientWidth, maxLeft);
          }
          if (nodeTop - margin < viewTop) {
            targetTop = Math.max(nodeTop - margin, 0);
          } else if (nodeBottom + margin > viewBottom) {
            const maxTop = Math.max(treeViewport.scrollHeight - treeViewport.clientHeight, 0);
            targetTop = Math.min(nodeBottom + margin - treeViewport.clientHeight, maxTop);
          }
          if (targetLeft !== null || targetTop !== null) {
            treeViewport.scrollTo({
              left: targetLeft ?? treeViewport.scrollLeft,
              top: targetTop ?? treeViewport.scrollTop,
              behavior: isPlaying ? 'smooth' : 'auto',
            });
          }
        }
      }
    }

    function applyCurrent(idx: number) {
      const clamped = Math.max(0, Math.min(idx, currentLine.moves.length));
      currentMoveIdx = clamped;
      lineState.set(currentLine, currentMoveIdx);
      board = cloneBoard(parsedInitialBoard);
      hands = createInitialHands();
      lastFrom = undefined;
      lastTo = undefined;
      latestMove = undefined;
      const sequence = gatherMoves(currentLine, currentMoveIdx);
      for (const mv of sequence) {
        const side: Side = mv.n % 2 === 1 ? 'B' : 'W';
        let moving: Piece | null = null;
        if (mv.drop) {
          const dropKind = demoteKind(mv.kind ?? '歩');
          const hand = hands[side];
          const idxInHand = hand.findIndex(k => k === dropKind);
          if (idxInHand >= 0) {
            hand.splice(idxInHand, 1);
          }
          moving = { side, kind: dropKind };
          lastFrom = undefined;
        } else if (mv.from) {
          const src = board[mv.from.r - 1][mv.from.f - 1];
          if (!src) continue;
          moving = { ...src };
          board[mv.from.r - 1][mv.from.f - 1] = null;
          lastFrom = mv.from;
        } else {
          continue;
        }
        const to = mv.to;
        const target = board[to.r - 1][to.f - 1];
        if (target && target.side !== side) {
          const capturedKind = demoteKind(target.kind);
          hands[side].push(capturedKind);
        }
        if (moving) {
          if (!mv.drop && mv.promoted) {
            moving.kind = promoteKind(moving.kind);
          }
          if (!mv.drop && mv.promotionDeclined && !mv.kind) {
            moving.kind = demoteKind(moving.kind);
          }
          if (mv.kind) {
            moving.kind = mv.kind;
          }
          board[to.r - 1][to.f - 1] = moving;
        }
        lastTo = to;
        latestMove = mv;
      }
      renderBoard();
      renderHands();
      updateMeta();
      updateComments();
      if (isPlaying && currentMoveIdx >= currentLine.moves.length) {
        stopAutoplay();
      }
    }

    function updateVariationUI() {
      renderMoveTree();
    }


    function setStartMoveError(message: string | null) {
      if (!startMoveControls || !startMoveFeedback) return;
      if (message) {
        startMoveControls.addClass('has-error');
        startMoveFeedback.setText(message);
      } else {
        startMoveControls.removeClass('has-error');
        startMoveFeedback.setText('');
      }
    }

    function handleStartMoveApply() {
      if (!startMoveInput) return;
      const raw = startMoveInput.value.trim();
      if (!raw) {
        setStartMoveError(null);
        return;
      }
      const moveNumber = parseInt(raw, 10);
      if (Number.isNaN(moveNumber)) {
        setStartMoveError('手数は数字で入力してください。');
        return;
      }
      const success = goToMoveNumber(moveNumber);
      if (!success) {
        setStartMoveError('指定した手が見つかりません。');
      } else {
        setStartMoveError(null);
        startMoveInput.value = moveNumber.toString();
      }
    }

    renderChild.registerDomEvent(container, 'keydown', (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!hasMoves) return;
      const rawTarget = event.target;
      const target = rawTarget instanceof HTMLElement ? rawTarget : null;
      const activeElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;

      const isEditable = (el: HTMLElement | null): boolean => {
        if (!el) return false;
        if (el.isContentEditable) return true;
        const tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      };

      if (isEditable(target) || (target && target.closest('input, textarea, select, [contenteditable="true"]'))) {
        return;
      }
      if (isEditable(activeElement) || (activeElement && activeElement.closest('input, textarea, select, [contenteditable="true"]'))) {
        return;
      }

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(Math.max(0, currentMoveIdx - 1));
          updateVariationUI();
          break;
        case 'ArrowRight':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(Math.min(currentLine.moves.length, currentMoveIdx + 1));
          updateVariationUI();
          break;
        case 'Home':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(0);
          updateVariationUI();
          break;
        case 'End':
          event.preventDefault();
          stopAutoplay();
          applyCurrent(currentLine.moves.length);
          updateVariationUI();
          break;
        case ' ': // Space key in some browsers
        case 'Space':
        case 'Spacebar':
          event.preventDefault();
          toggleAutoplay();
          break;
        default:
          break;
      }
    });

    updatePlayButton();
    applyCurrent(0);
    updateVariationUI();
    if (hasMoves && requestedInitialMove !== undefined && !Number.isNaN(requestedInitialMove)) {
      if (startMoveInput) {
        startMoveInput.value = requestedInitialMove.toString();
      }
      const success = goToMoveNumber(requestedInitialMove);
      if (!success) {
        setStartMoveError('指定した手が見つかりません。');
      }
    }
  }
