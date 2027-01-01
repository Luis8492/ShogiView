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

/** What the viewers show below the board. The user changes it there. */
export interface ViewPreferences {
  evalUnit: EvalUnit;
  showGraph: boolean;
  showVariationTree: boolean;
}

export interface ShogiViewSettings extends ViewPreferences {
  boardStyle: BoardStyle;
  controlButtonLabelMode: ControlButtonLabelMode;
  boardWidthMode: BoardWidthMode;
  boardWrapperWidth: number;
  /** Chosen in the evaluation menu of a viewer. */
  analysisLevel: AnalysisLevel;
}

export const DEFAULT_SETTINGS: ShogiViewSettings = {
  boardStyle: 'simple',
  controlButtonLabelMode: 'text-with-icon',
  boardWidthMode: 'auto',
  boardWrapperWidth: 560,
  analysisLevel: 'standard',
  evalUnit: 'rate',
  showGraph: true,
  showVariationTree: true,
};
