import { emptyHands, handicapBoard, initialBoard } from './board';
import { parseBodDiagram } from './bod';
import { parseCsaPosition } from './csa';
import { parseKif } from './kif';
import { parseSfen } from './sfen';
import type { ParsedSource, Position, Side, SourceFormat, VariationLine } from './types';

function turnLabel(turn: Side): string {
  return turn === 'B' ? '先手番' : '後手番';
}

function positionOnly(header: Record<string, string>, position: Position): ParsedSource {
  const root: VariationLine = { startMoveNumber: 1, moves: [], leadVariations: [], isExpanded: true };
  return {
    header,
    root,
    initialBoard: position.board,
    initialHands: position.hands,
    initialTurn: position.turn,
  };
}

function parseKifSource(text: string): ParsedSource {
  const { header, root } = parseKif(text);
  const diagram = parseBodDiagram(text);
  if (diagram.rowCount > 0) {
    return {
      header,
      root,
      initialBoard: diagram.board,
      initialHands: diagram.hands,
      initialTurn: diagram.turn ?? 'B',
    };
  }
  const handicap = handicapBoard(header['手合割']);
  return {
    header,
    root,
    initialBoard: handicap ?? initialBoard(),
    initialHands: emptyHands(),
    initialTurn: handicap ? 'W' : 'B', // 駒落ちは上手から指す
  };
}

export function parseSource(text: string, format: SourceFormat = 'kif'): ParsedSource {
  switch (format) {
    case 'sfen': {
      const position = parseSfen(text);
      return positionOnly({ 形式: 'SFEN', 手番: turnLabel(position.turn) }, position);
    }
    case 'bod': {
      const { board, hands, turn } = parseBodDiagram(text);
      const header: Record<string, string> = { 形式: 'BOD' };
      if (turn) header['手番'] = turnLabel(turn);
      return positionOnly(header, { board, hands, turn: turn ?? 'B' });
    }
    case 'csa': {
      const { board, hands, turn } = parseCsaPosition(text);
      const header: Record<string, string> = { 形式: 'CSA' };
      if (turn) header['手番'] = turnLabel(turn);
      return positionOnly(header, { board, hands, turn: turn ?? 'B' });
    }
    default:
      return parseKifSource(text);
  }
}
