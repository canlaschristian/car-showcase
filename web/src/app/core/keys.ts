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
 * Whether something that lies open over the page has this key: a menu has all of them, and a panel at the side, such as
 * the settings, only Escape, which closes it. The car beside it stays the visitor's to change.
 */
const isTakenByWhatIsOpen = (key: string) =>
  [...document.querySelectorAll('[popover]')].some(
    (each) =>
      each.matches(':popover-open') &&
      (key === 'Escape' || each.getAttribute('popover') !== 'manual'),
  );

/**
 * Whether a key is the page's to take: not the browser's, which takes it with Alt, Ctrl or the command key (Alt and
 * the left arrow mean "back"), not a held key's, which would run from car to car, not that of a menu or a panel which
 * lies open over the page, and not a control's that has the focus and uses the key itself, such as a text field.
 * An option of the panel is a radio button and keeps the focus after a click. It uses the arrows, but not Escape, and
 * neither does a field for a colour: the browser's window for the colours has its own keys.
 */
export function keyForThePage(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  if (isTakenByWhatIsOpen(event.key)) {
    return false;
  }
  const target = event.target;
  if (target instanceof HTMLInputElement && ['radio', 'color'].includes(target.type)) {
    return event.key === 'Escape';
  }
  return !(
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
      target.closest(USES_ARROWS) !== null)
  );
}

/** The arrow keys that lead to the next car and to the one before. Up and down scroll the panel beside the car. */
export const CAR_STEPS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowLeft: -1 };
