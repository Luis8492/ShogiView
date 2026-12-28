import { Plugin, addIcon, removeIcon } from 'obsidian';

export const PIECE_ICON = 'shogi-kif-viewer-piece';
export const SEARCH_ICON = 'shogi-kif-viewer-search';

// Drawn on Lucide's 24-unit canvas, then scaled to the 100-unit canvas that addIcon expects.
function lucideStyle(shapes: string): string {
  return '<g transform="scale(4.16667)" fill="none" stroke="currentColor" stroke-width="2" '
    + `stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`;
}

const ICONS: Record<string, string> = {
  [PIECE_ICON]: lucideStyle('<path d="M12 2l6 3 2.5 16h-17L6 5z"/>'),
  [SEARCH_ICON]: lucideStyle(
    '<path d="M10 21H3L5.5 5l6-3 6 3 .7 4.5"/><circle cx="16.5" cy="16" r="3.5"/><path d="M22 21.5l-3-3"/>',
  ),
};

export function registerIcons(plugin: Plugin): void {
  for (const [id, content] of Object.entries(ICONS)) {
    addIcon(id, content);
    plugin.register(() => removeIcon(id));
  }
}
