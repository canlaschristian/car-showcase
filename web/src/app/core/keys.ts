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

/** The keys of the page that a radio button has no use for: the views, and the way back. */
const NOT_FOR_RADIO_BUTTONS = /^([1-9]|Escape)$/;

/** A menu that lies open over the page, such as the settings. */
const OPEN_MENU = ':popover-open';

/**
 * Whether a key is the page's to take: not the browser's, which takes it with Alt, Ctrl or the command key (Alt and
 * the left arrow mean "back"), and which closes an open menu with Escape, not a held key's, which would run from car to
 * car, and not a control's that has the focus and uses the key itself, such as a text field or a slider in the panel.
 * An option of the panel is a radio button and keeps the focus after a click. It uses the arrows, but neither the
 * numbers nor Escape.
 */
export function keyForThePage(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  if (document.querySelector(OPEN_MENU) !== null) {
    return false;
  }
  const target = event.target;
  if (target instanceof HTMLInputElement && target.type === 'radio') {
    return NOT_FOR_RADIO_BUTTONS.test(event.key);
  }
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
