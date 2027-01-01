import { App, PluginSettingTab, Setting, TextComponent } from 'obsidian';

import type ShogiKifViewer from '../main';
import type { BoardStyle, BoardWidthMode, ControlButtonLabelMode } from './settings';

const MIN_BOARD_WRAPPER_WIDTH = 360;
const MAX_BOARD_WRAPPER_WIDTH = 1400;

interface SettingRow {
  name: string;
  desc: string;
  /** Must not return anything: Obsidian would take it for a function that cleans up. */
  render: (setting: Setting) => void;
}

export class ShogiViewSettingTab extends PluginSettingTab {
  plugin: ShogiKifViewer;
  private widthSetting: Setting | null = null;

  constructor(app: App, plugin: ShogiKifViewer) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** Obsidian 1.13 and later show the settings from this list and find them in the search of the settings. */
  override getSettingDefinitions(): SettingRow[] {
    return [
      {
        name: 'Board style',
        desc: 'Choose plain characters or a wooden board with shogi pieces. Position search always uses plain characters',
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown
              .addOption('simple', 'Simple')
              .addOption('realistic', 'Realistic')
              .setValue(this.plugin.settings.boardStyle)
              .onChange(async (value) => {
                this.plugin.settings.boardStyle = value as BoardStyle;
                this.plugin.updateBoardStyle();
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: 'Control button labels',
        desc: 'Choose whether the First/Back/Forward/Last/Autoplay buttons show text with icons or icons only',
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown
              .addOption('text-with-icon', 'Text + icon')
              .addOption('icon-only', 'Icon only')
              .setValue(this.plugin.settings.controlButtonLabelMode)
              .onChange(async (value) => {
                this.plugin.settings.controlButtonLabelMode = value as ControlButtonLabelMode;
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: 'Board width mode',
        desc: 'Choose whether the board + captured pieces width is automatically derived from the note area or fixed manually',
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown
              .addOption('auto', 'Auto')
              .addOption('manual', 'Manual')
              .setValue(this.plugin.settings.boardWidthMode)
              .onChange(async (value) => {
                this.plugin.settings.boardWidthMode = value as BoardWidthMode;
                this.updateWidthInputState();
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: 'Board wrapper width (px)',
        desc: `Set the board-wrapper width between ${MIN_BOARD_WRAPPER_WIDTH}px and ${MAX_BOARD_WRAPPER_WIDTH}px when Manual mode is selected`,
        render: (setting) => {
          this.renderWidth(setting);
        },
      },
    ];
  }

  /** Shows the same settings in older versions of Obsidian, which do not know `getSettingDefinitions`. */
  override display(): void {
    this.containerEl.empty();
    for (const { name, desc, render } of this.getSettingDefinitions()) {
      render(new Setting(this.containerEl).setName(name).setDesc(desc));
    }
  }

  private renderWidth(setting: Setting): void {
    this.widthSetting = setting;
    setting.addText((text) => {
      text
        .setPlaceholder('560')
        .setValue(String(this.plugin.settings.boardWrapperWidth))
        .onChange(() => {
          // Do not commit while typing. Commit on blur/Enter.
        });

      text.inputEl.type = 'number';
      text.inputEl.min = String(MIN_BOARD_WRAPPER_WIDTH);
      text.inputEl.max = String(MAX_BOARD_WRAPPER_WIDTH);
      text.inputEl.step = '1';

      text.inputEl.addEventListener('blur', () => {
        void this.commitManualWidth(text);
      });

      text.inputEl.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void this.commitManualWidth(text);
        text.inputEl.blur();
      });
    });
    this.updateWidthInputState();
  }

  private updateWidthInputState(): void {
    if (!this.widthSetting) return;
    const { settingEl, controlEl } = this.widthSetting;
    const isManual = this.plugin.settings.boardWidthMode === 'manual';
    settingEl.toggleClass('is-disabled', !isManual);
    controlEl.toggleClass('is-disabled', !isManual);
    const input = controlEl.querySelector('input');
    if (input) input.disabled = !isManual;
  }

  private async commitManualWidth(text: TextComponent): Promise<void> {
    const parsed = Number.parseInt(text.getValue().trim(), 10);
    if (!Number.isFinite(parsed)) {
      text.setValue(String(this.plugin.settings.boardWrapperWidth));
      return;
    }

    const clamped = Math.max(MIN_BOARD_WRAPPER_WIDTH, Math.min(MAX_BOARD_WRAPPER_WIDTH, parsed));
    text.setValue(String(clamped));
    if (this.plugin.settings.boardWrapperWidth === clamped) return;

    this.plugin.settings.boardWrapperWidth = clamped;
    await this.plugin.saveSettings();
  }
}
