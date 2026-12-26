import { letPopoversWork } from '../ui/popover.testing';
import { CAR_STEPS, keyForThePage } from './keys';

describe('keyForThePage', () => {
  let place: HTMLElement;

  beforeEach(() => {
    place = document.createElement('div');
    document.body.append(place);
  });
  afterEach(() => place.remove());

  /** Presses a key on an element, and gives what the page decides about it. */
  const press = (target: HTMLElement, key = 'ArrowRight', init: KeyboardEventInit = {}) => {
    let answer: boolean | undefined;
    target.addEventListener('keydown', (event) => (answer = keyForThePage(event)), {
      once: true,
    });
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
    return answer;
  };
  const make = (html: string) => {
    place.innerHTML = html;
    return place.querySelector<HTMLElement>('[data-target]')!;
  };

  it('takes a key that nothing else uses', () => {
    expect(press(make('<button data-target>Side</button>'))).toBe(true);
  });

  it('leaves a held key to the browser, so that the page takes one step for each press', () => {
    expect(press(make('<button data-target>Side</button>'), 'ArrowRight', { repeat: true })).toBe(
      false,
    );
  });

  it('leaves the keys with Alt, Ctrl or the command key to the browser', () => {
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
      expect(
        press(make('<button data-target>Side</button>'), 'ArrowLeft', { [modifier]: true }),
      ).toBe(false);
    }
  });

  it('leaves the keys to a field, and the arrows to every control that uses them', () => {
    const controls = [
      '<input data-target type="radio" />',
      '<textarea data-target></textarea>',
      ...[
        'radio',
        'slider',
        'spinbutton',
        'tab',
        'option',
        'menuitem',
        'menuitemcheckbox',
        'menuitemradio',
        'combobox',
        'gridcell',
        'treeitem',
        'separator',
      ].map((role) => `<div data-target role="${role}" tabindex="0"></div>`),
    ];

    expect(controls.filter((html) => press(make(html)) !== false)).toEqual([]);
  });

  it.each(['radio', 'color'])(
    'takes Escape from a field of type %s, which does not use it',
    (type) => {
      expect(press(make(`<input data-target type="${type}" />`), 'Escape')).toBe(true);
      expect(press(make(`<input data-target type="${type}" />`), 'ArrowRight')).toBe(false);
    },
  );

  it('leaves a radio button the keys that move between the options, and every other one', () => {
    const keys = ['ArrowDown', 'ArrowLeft', 'Home', 'End', ' ', 'Enter', '1', 'a'];

    const taken = keys.filter((key) => press(make('<input data-target type="radio" />'), key));

    expect(taken).toEqual([]);
  });

  it('leaves Escape to a field, a list, a slider and a menu', () => {
    const controls = [
      '<input data-target type="text" />',
      '<input data-target type="number" />',
      '<input data-target type="range" />',
      '<textarea data-target></textarea>',
      '<select data-target></select>',
      '<div role="menu"><button data-target role="menuitem">Quality</button></div>',
      '<div data-target role="radio" tabindex="0"></div>',
    ];

    expect(controls.filter((html) => press(make(html), 'Escape'))).toEqual([]);
  });

  it('leaves every key to an open menu, and to an open panel at the side only Escape', () => {
    const end = letPopoversWork();
    const button = make(
      '<button data-target>Side</button><div popover="auto"></div><div popover="manual"></div>',
    );
    const [menu, panel] = place.querySelectorAll<HTMLElement>('[popover]');
    const taken = () => ['Escape', 'ArrowRight'].filter((key) => press(button, key));
    const seen = [taken()];

    menu.showPopover();
    seen.push(taken());
    menu.hidePopover();
    panel.showPopover();
    seen.push(taken());
    panel.hidePopover();
    seen.push(taken());
    end();

    expect(seen).toEqual([['Escape', 'ArrowRight'], [], ['ArrowRight'], ['Escape', 'ArrowRight']]);
  });

  it('leads to the neighbouring car with left and right only, because up and down scroll a panel', () => {
    expect(CAR_STEPS).toEqual({ ArrowLeft: -1, ArrowRight: 1 });
  });

  it('leaves the arrows to a widget that moves the focus between its parts', () => {
    for (const role of ['toolbar', 'radiogroup', 'tablist', 'menubar', 'listbox', 'grid', 'tree']) {
      const inside = make(`<div role="${role}"><button data-target>Part</button></div>`);
      expect(press(inside), role).toBe(false);
    }
  });
});
