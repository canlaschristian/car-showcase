import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Turn } from '../../showroom/contract';
import { TurnPad } from './turn-pad';

describe('TurnPad', () => {
  let pad: ComponentFixture<TurnPad>;
  /** How far the buttons have turned and zoomed the car, in whole steps, for each way. */
  let turned: Partial<Record<Turn, number>>;
  let pieces: number;
  let left: number;

  const buttons = () => [
    ...(pad.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
  ];
  const button = (name: string) => {
    const found = buttons().find((each) => each.getAttribute('aria-label') === name);
    if (!found) {
      throw new Error(`There is no button "${name}".`);
    }
    return found;
  };

  const pointer = (type: string, on: HTMLElement, init: PointerEventInit = {}) =>
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...init }));
  /** The browser sends it after the mouse or the finger has let a button go. A key or a voice sends one without a count. */
  const click = (on: HTMLElement, detail = 1) =>
    on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
  /** Whether the page has taken the key, so that the browser does nothing with it. */
  const key = (type: string, name: string, on: HTMLElement, init: KeyboardEventInit = {}) =>
    !on.dispatchEvent(
      new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, ...init }),
    );
  const end = (...ways: Turn[]) => {
    pad.componentRef.setInput('ends', ways);
    pad.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    pad = TestBed.createComponent(TurnPad);
    turned = {};
    pieces = 0;
    left = 0;
    pad.componentInstance.turn.subscribe(({ way, share }) => {
      turned[way] = (turned[way] ?? 0) + share;
      pieces++;
    });
    pad.componentInstance.leave.subscribe(() => left++);
    end();
  });

  afterEach(() => vi.useRealTimers());

  it('is a group with a button for every way, whose words are the same for a screen reader and under the mouse', () => {
    const names = ['Turn left', 'Turn right', 'Look from higher', 'Look from lower'];
    const group = (pad.nativeElement as HTMLElement).querySelector('[role=group]');

    expect(group?.getAttribute('aria-label')).toBe('Turn and zoom the car');
    expect(buttons().map((each) => each.title)).toEqual([...names, 'Come closer', 'Go back']);
    expect(buttons().map((each) => each.getAttribute('aria-label'))).toEqual(
      buttons().map((each) => each.title),
    );
    expect(buttons().every((each) => each.querySelector('svg path'))).toBe(true);
  });

  it('takes one whole step at a press, with the mouse, a key or a voice', () => {
    buttons().forEach((each) => click(each));
    expect(turned).toEqual({ left: 1, right: 1, higher: 1, lower: 1, closer: 1, farther: 1 });

    click(button('Turn left'), 0);
    expect(turned.left).toBe(2);
  });

  describe('while a button is held', () => {
    const hold = (name: string, ms: number, init?: PointerEventInit) => {
      pointer('pointerdown', button(name), init);
      vi.advanceTimersByTime(ms);
    };

    it('goes on after a moment, evenly and in small pieces, until it is let go', () => {
      hold('Turn right', 390);
      expect(turned).toEqual({});

      vi.advanceTimersByTime(1000);
      expect(turned.right).toBeCloseTo(3, 0);
      expect(pieces).toBeGreaterThan(40);

      pointer('pointerup', button('Turn right'));
      const [at, inPieces] = [turned.right, pieces];
      vi.advanceTimersByTime(1000);
      expect([turned.right, pieces]).toEqual([at, inPieces]);
    });

    it('takes no further step for the click that ends it, but for the next one', () => {
      hold('Come closer', 1400);
      pointer('pointerup', button('Come closer'));
      const at = turned.closer!;

      click(button('Come closer'));
      expect(turned.closer).toBe(at);

      click(button('Come closer'));
      expect(turned.closer).toBe(at + 1);
    });

    it('hears a voice that presses a button after that, also when the browser sent no click for its end', () => {
      hold('Turn left', 1400);
      pointer('pointerup', button('Turn left'));
      const at = turned.left!;

      click(button('Turn left'), 0);

      expect(turned.left).toBe(at + 1);
    });

    it('takes a press that is not long for one step', () => {
      hold('Look from higher', 200);
      pointer('pointerup', button('Look from higher'));
      click(button('Look from higher'));
      vi.advanceTimersByTime(2000);

      expect(turned).toEqual({ higher: 1 });
    });

    it.each(['pointerleave', 'pointercancel'])(
      'stops at %s, when the mouse leaves it or the browser takes the finger to scroll',
      (type) => {
        hold('Turn right', 1400);
        // Neither of them bubbles for a button.
        pointer(type, button('Turn right'), { bubbles: type === 'pointercancel' });
        const at = turned.right;
        vi.advanceTimersByTime(1000);

        expect(at).toBeGreaterThan(2);
        expect(turned.right).toBe(at);
      },
    );

    it('stops when the window or the button loses the focus, because nobody hears then that it is let go', () => {
      hold('Turn right', 1400);
      window.dispatchEvent(new FocusEvent('blur'));
      const byMouse = turned.right;
      vi.advanceTimersByTime(1000);
      key('keydown', 'ArrowLeft', button('Turn right'));
      vi.advanceTimersByTime(1400);
      button('Turn right').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      const byKey = turned.left;
      vi.advanceTimersByTime(1000);

      expect(turned).toEqual({ right: byMouse, left: byKey });
    });

    it('stops when the pad goes', () => {
      hold('Turn right', 1400);
      pad.destroy();

      expect(vi.getTimerCount()).toBe(0);
    });

    it('is only the left button of the mouse', () => {
      hold('Turn right', 1400, { button: 2 });

      expect(turned).toEqual({});
    });
  });

  describe('at an end', () => {
    it('has nothing to do for its button, which keeps its place and the focus', () => {
      end('lower', 'farther');
      const off = buttons().filter((each) => each.getAttribute('aria-disabled') === 'true');
      buttons().forEach((each) => click(each));

      expect(off.map((each) => each.title)).toEqual(['Look from lower', 'Go back']);
      expect(off.every((each) => !each.disabled)).toBe(true);
      expect(turned).toEqual({ left: 1, right: 1, higher: 1, closer: 1 });
    });

    it('stops a button that is held, and the keys', () => {
      pointer('pointerdown', button('Turn left'));
      vi.advanceTimersByTime(1000);
      const at = turned.left;
      end('left');
      vi.advanceTimersByTime(1000);
      // Without that the key would lead to the next car.
      const taken = key('keydown', 'ArrowLeft', button('Turn left'));

      expect(at).toBeGreaterThan(1);
      expect(turned).toEqual({ left: at });
      expect(taken).toBe(true);
    });
  });

  describe('with the keyboard', () => {
    it('turns with the arrow keys and zooms with + and -, whichever of its buttons has the focus', () => {
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'];
      const taken = keys.map((name) => {
        const on = button('Go back');
        const was = key('keydown', name, on);
        key('keyup', name, on);
        return was;
      });

      // On many keyboards + is = with the shift key, and nobody has to find that one for a zoom.
      expect(turned).toEqual({ left: 1, right: 1, higher: 1, lower: 1, closer: 2, farther: 1 });
      expect(taken).toEqual(keys.map(() => true));
    });

    it('leaves every other key alone, and those that the browser takes with Ctrl, Alt or the command key', () => {
      const on = button('Turn left');
      const taken = [
        key('keydown', 'Tab', on),
        key('keydown', 'a', on),
        key('keydown', '+', on, { ctrlKey: true }),
        key('keydown', '-', on, { metaKey: true }),
        key('keydown', 'ArrowLeft', on, { altKey: true }),
      ];
      vi.advanceTimersByTime(1400);

      expect(taken).toEqual([false, false, false, false, false]);
      expect(turned).toEqual({});
    });

    it('goes on while a key is held as it does for a button, and not as fast as the system repeats it', () => {
      const on = button('Turn left');
      key('keydown', 'ArrowRight', on);
      expect(turned).toEqual({ right: 1 });

      for (let k = 0; k < 35; k++) {
        vi.advanceTimersByTime(40);
        expect(key('keydown', 'ArrowRight', on, { repeat: true })).toBe(true);
      }
      key('keyup', 'ArrowRight', on);
      const at = turned.right;
      vi.advanceTimersByTime(1000);

      expect(at).toBeCloseTo(4, 0);
      expect(turned).toEqual({ right: at });
    });

    it('goes on while Enter holds a button, for which the browser would send one click after the other', () => {
      const on = button('Come closer');
      const first = key('keydown', 'Enter', on);
      click(on, 0);
      vi.advanceTimersByTime(1400);
      const next = key('keydown', 'Enter', on, { repeat: true });
      key('keyup', 'Enter', on);
      const at = turned.closer;
      vi.advanceTimersByTime(1000);

      expect([first, next]).toEqual([false, true]);
      expect(at).toBeCloseTo(4, 0);
      expect(turned.closer).toBe(at);
    });

    it('goes on while the space bar holds a button, which sends its click only when it is let go', () => {
      const on = button('Come closer');
      const down = key('keydown', ' ', on);
      vi.advanceTimersByTime(1400);
      const long = key('keyup', ' ', on);
      const at = turned.closer;

      key('keydown', ' ', on);
      vi.advanceTimersByTime(100);
      const short = key('keyup', ' ', on);

      // The browser sends no click where the page has taken the end of the press.
      expect([down, long, short]).toEqual([false, true, false]);
      expect(at).toBeCloseTo(3, 0);
      expect(turned.closer).toBe(at);
    });

    it('asks to be closed with Escape, and takes the key, which would lead up to the hall', () => {
      expect(key('keydown', 'Escape', button('Look from higher'))).toBe(true);
      expect(left).toBe(1);
    });
  });

  it('opens no menu under a finger that rests on a button', () => {
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

    expect(button('Turn left').dispatchEvent(menu)).toBe(false);
  });
});
