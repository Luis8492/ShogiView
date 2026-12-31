import type { EvalUnit } from './evaluation/evaluation';

export type BoardStyle = 'simple' | 'realistic';
export type ControlButtonLabelMode = 'text-with-icon' | 'icon-only';
export type BoardWidthMode = 'auto' | 'manual';
export type AnalysisLevel = 'light' | 'standard' | 'deep';

/** How many nodes the engine searches for each position. */
export const ANALYSIS_LEVELS: Record<AnalysisLevel, { label: string; nodes: number }> = {
  light: { label: 'Light', nodes: 1_000_000 },
  standard: { label: 'Standard', nodes: 2_000_000 },
  deep: { label: 'Deep', nodes: 4_000_000 },
};

export interface ShogiViewSettings {
  boardStyle: BoardStyle;
  controlButtonLabelMode: ControlButtonLabelMode;
  boardWidthMode: BoardWidthMode;
  boardWrapperWidth: number;
  /** Chosen in the evaluation menu of a viewer. */
  analysisLevel: AnalysisLevel;
  /** Chosen above the graph of a viewer. */
  evalUnit: EvalUnit;
}

export const DEFAULT_SETTINGS: ShogiViewSettings = {
  boardStyle: 'simple',
  controlButtonLabelMode: 'text-with-icon',
  boardWidthMode: 'auto',
  boardWrapperWidth: 560,
  analysisLevel: 'standard',
  evalUnit: 'rate',
};
