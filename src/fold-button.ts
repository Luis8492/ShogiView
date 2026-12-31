/** Creates a button that shows and hides a part of the viewer. The caller sets `aria-expanded`, which turns the arrow. */
export function createFoldButton(container: HTMLElement, part: string, onClick: () => void): HTMLButtonElement {
  const button = container.createEl('button', {
    cls: 'fold-button',
    attr: { type: 'button', title: `Show or hide the ${part}` },
  });
  const arrow = button.createSvg('svg', { cls: 'fold-arrow', attr: { viewBox: '0 0 24 24', 'aria-hidden': 'true' } });
  arrow.createSvg('path', { attr: { d: 'M9 6l6 6-6 6' } });
  button.addEventListener('click', onClick);
  return button;
}
