/** Roles of controls that use the arrow keys themselves (WAI-ARIA). */
const ARROW_ROLES = new Set([
  'radio',
  'slider',
  'spinbutton',
  'tab',
  'listbox',
  'option',
  'menu',
  'menuitem',
  'combobox',
  'grid',
  'tree',
]);

/**
 * Whether a key is the page's to take: not the browser's, which takes it with Alt, Ctrl or the command key (Alt and
 * the left arrow mean "back"), and not a control's that has the focus and uses the key itself, such as a text field
 * or a slider in the panel.
 */
export function keyForThePage(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  const target = event.target;
  return !(
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
      ARROW_ROLES.has(target.getAttribute('role') ?? ''))
  );
}

/** The arrow keys that lead to the next car, and those that lead to the one before, as in the hall. */
export const CAR_STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};
