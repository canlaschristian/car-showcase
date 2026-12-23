import { keyForThePage } from './keys';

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

  it('takes the numbers and Escape from a radio button, which uses neither of them', () => {
    const keys = ['1', '5', '9', 'Escape'];

    const kept = keys.filter((key) => !press(make('<input data-target type="radio" />'), key));

    expect(kept).toEqual([]);
  });

  it('leaves a radio button the keys that move between the options, and every other one', () => {
    const keys = ['ArrowDown', 'ArrowLeft', 'Home', 'End', ' ', 'Enter', '0', 'a'];

    const taken = keys.filter((key) => press(make('<input data-target type="radio" />'), key));

    expect(taken).toEqual([]);
  });

  it('leaves the numbers and Escape to a field, a list, a slider and a menu', () => {
    const controls = [
      '<input data-target type="text" />',
      '<input data-target type="number" />',
      '<input data-target type="range" />',
      '<textarea data-target></textarea>',
      '<select data-target></select>',
      '<div role="menu"><button data-target role="menuitem">Quality</button></div>',
      '<div data-target role="radio" tabindex="0"></div>',
    ];

    for (const key of ['5', 'Escape']) {
      expect(controls.filter((html) => press(make(html), key))).toEqual([]);
    }
  });

  it('takes no key while a menu is open, which Escape closes first', () => {
    const button = make('<button data-target>Side</button>');
    const keys = ['Escape', 'ArrowRight', '1'];
    // The browser of the unit tests cannot open a menu. In a real one, e2e/settings.spec.ts does.
    const find = vi.spyOn(document, 'querySelector');
    find.mockImplementation((selector) => (selector === ':popover-open' ? button : null));

    const whileOpen = keys.filter((key) => press(button, key));
    find.mockRestore();

    expect(whileOpen).toEqual([]);
    expect(keys.filter((key) => press(button, key))).toEqual(keys);
  });

  it('leaves the arrows to a widget that moves the focus between its parts', () => {
    for (const role of ['toolbar', 'radiogroup', 'tablist', 'menubar', 'listbox', 'grid', 'tree']) {
      const inside = make(`<div role="${role}"><button data-target>Part</button></div>`);
      expect(press(inside), role).toBe(false);
    }
  });
});
