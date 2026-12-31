import { isEvaluationLine, readEvaluation } from '../evaluation/evaluation-comment';
import { emptyHands, handicapBoard, initialBoard } from './board';
import { parseBodDiagram } from './bod';
import { parseCsaPosition } from './csa';
import { createRootLine, parseKif } from './kif';
import { parseSfen } from './sfen';
import type { ParsedSource, Position, Side, SourceFormat } from './types';

function turnLabel(turn: Side): string {
  return turn === 'B' ? '先手番' : '後手番';
}

/** What a comment line starts with. CSA has its own mark for comments. */
export function commentMarker(format: SourceFormat): string {
  return format === 'csa' ? '\'*' : '*';
}

/** Reads a record that is a single position. Of the comments, only evaluations are used. */
function positionOnly(text: string, format: SourceFormat, header: Record<string, string>, position: Position): ParsedSource {
  const root = createRootLine();
  const marker = commentMarker(format);
  const evaluations: string[] = [];
  text.split(/\r?\n/).forEach((raw, sourceLine) => {
    const line = raw.trim();
    const comment = line.startsWith(marker) ? line.slice(marker.length).trim() : '';
    if (!isEvaluationLine(comment)) return;
    evaluations.push(comment);
    root.evaluationLines.push(sourceLine);
  });
  root.evaluation = readEvaluation(evaluations);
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
      return positionOnly(text, format, { 形式: 'SFEN', 手番: turnLabel(position.turn) }, position);
    }
    case 'bod': {
      const { board, hands, turn } = parseBodDiagram(text);
      const header: Record<string, string> = { 形式: 'BOD' };
      if (turn) header['手番'] = turnLabel(turn);
      return positionOnly(text, format, header, { board, hands, turn: turn ?? 'B' });
    }
    case 'csa': {
      const { board, hands, turn } = parseCsaPosition(text);
      const header: Record<string, string> = { 形式: 'CSA' };
      if (turn) header['手番'] = turnLabel(turn);
      return positionOnly(text, format, header, { board, hands, turn: turn ?? 'B' });
    }
    default:
      return parseKifSource(text);
  }
}
