/**
 * Roles of controls that use the arrow keys themselves (WAI-ARIA), and of widgets that move the focus between
 * their parts with them, such as a toolbar of buttons.
 */
const ARROW_ROLES = [
  'radio',
  'radiogroup',
  'slider',
  'spinbutton',
  'tab',
  'tablist',
  'listbox',
  'option',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'combobox',
  'grid',
  'gridcell',
  'row',
  'tree',
  'treegrid',
  'treeitem',
  'toolbar',
  'separator',
];
const USES_ARROWS = ARROW_ROLES.map((role) => `[role='${role}']`).join(', ');

/**
 * Whether a key is the page's to take: not the browser's, which takes it with Alt, Ctrl or the command key (Alt and
 * the left arrow mean "back"), not a held key's, which would run from car to car, and not a control's that has the
 * focus and uses the key itself, such as a text field or a slider in the panel.
 */
export function keyForThePage(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  const target = event.target;
  return !(
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
      target.closest(USES_ARROWS) !== null)
  );
}

/** The arrow keys that lead to the next car, and those that lead to the one before, as in the hall. */
export const CAR_STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};
