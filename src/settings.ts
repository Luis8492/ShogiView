export type BoardStyle = 'simple' | 'realistic';
export type ControlButtonLabelMode = 'text-with-icon' | 'icon-only';
export type BoardWidthMode = 'auto' | 'manual';

export interface ShogiViewSettings {
  boardStyle: BoardStyle;
  controlButtonLabelMode: ControlButtonLabelMode;
  boardWidthMode: BoardWidthMode;
  boardWrapperWidth: number;
}

export const DEFAULT_SETTINGS: ShogiViewSettings = {
  boardStyle: 'simple',
  controlButtonLabelMode: 'text-with-icon',
  boardWidthMode: 'auto',
  boardWrapperWidth: 560,
};
