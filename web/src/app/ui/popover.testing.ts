/**
 * The browser of the unit tests has no popovers. This does what a real one does, as far as the page needs it: a click on
 * a button with "popovertarget" opens and closes one, and both events come, the second one a moment later. The real one
 * is in the tests of e2e/.
 *
 * @returns A function that takes it away again.
 */
export function letPopoversWork(): () => void {
  const open = new Set<Element>();
  const change = (element: HTMLElement, opens: boolean) => {
    if (open.has(element) === opens) {
      return;
    }
    const states = { oldState: opens ? 'closed' : 'open', newState: opens ? 'open' : 'closed' };
    element.dispatchEvent(Object.assign(new Event('beforetoggle'), states));
    if (opens) {
      open.add(element);
      // It takes every closed one for hidden, and gives nothing in it the focus.
      element.style.display = 'block';
    } else {
      open.delete(element);
      element.style.display = '';
    }
    setTimeout(() => element.dispatchEvent(Object.assign(new Event('toggle'), states)));
  };
  const click = ({ target }: Event) => {
    const button = (target as Element).closest('[popovertarget]');
    const popover = button && document.getElementById(button.getAttribute('popovertarget')!);
    if (popover) {
      const only = button.getAttribute('popovertargetaction');
      change(popover, only ? only === 'show' : !open.has(popover));
    }
  };
  const prototype = HTMLElement.prototype;
  const matches = prototype.matches;
  Object.assign(prototype, {
    showPopover(this: HTMLElement) {
      change(this, true);
    },
    hidePopover(this: HTMLElement) {
      change(this, false);
    },
    matches(this: HTMLElement, selector: string) {
      return selector === ':popover-open' ? open.has(this) : matches.call(this, selector);
    },
  });
  document.addEventListener('click', click);
  return () => {
    document.removeEventListener('click', click);
    Object.assign(prototype, { matches });
    delete (prototype as Partial<HTMLElement>).showPopover;
    delete (prototype as Partial<HTMLElement>).hidePopover;
  };
}
