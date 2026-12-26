import { listenToVisitor } from './hall-input';

describe('listenToVisitor', () => {
  let canvas: HTMLCanvasElement;
  let heard: string[];
  let stop: () => void;
  /** Whether the walk takes a step. It does not, for example, while the hall lies hidden behind another page. */
  let takes: boolean;
  /** Whether a drag turns the car, as in the configurator. */
  let turning: boolean;
  /** The clicks that the visitor heard. */
  let clicks: string[];
  /** Whether the visitor held the canvas, each time that changed. */
  let holds: boolean[];
  /** Where the mouse was over the canvas, each time the visitor heard of it. */
  let places: string[];
  /** How large the canvas is on the page. A canvas that is hidden has no size. */
  let size: { width: number; height: number };

  /** One finger of several on a touch screen. Each has its own number; the first of a touch is the primary one. */
  const finger = (type: string, id: number, x: number, y: number, isPrimary = false, button = 0) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id,
        isPrimary,
        clientX: x,
        clientY: y,
        button,
        bubbles: true,
      }),
    );
  /** The mouse: always pointer 1, and always the primary one. */
  const pointer = (type: string, x: number, y: number, button = 0) =>
    finger(type, 1, x, y, true, button);
  const key = (name: string, more: KeyboardEventInit = {}, target: EventTarget = document.body) => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...more,
    });
    target.dispatchEvent(event);
    return event;
  };
  const round = (value: number) => Math.round(value * 1000) / 1000;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    // Without a real page it would have no size.
    size = { width: 400, height: 300 };
    Object.defineProperty(canvas, 'clientWidth', { get: () => size.width });
    Object.defineProperty(canvas, 'clientHeight', { get: () => size.height });
    // The test browser knows of no pressed pointer, so it would refuse to hold one.
    canvas.setPointerCapture = () => undefined;
    document.body.append(canvas);
    heard = [];
    takes = true;
    turning = false;
    clicks = [];
    holds = [];
    places = [];
    stop = listenToVisitor(canvas, {
      push: (by) => heard.push(`push ${round(by)}`),
      step: (direction, held) => {
        heard.push(`step ${direction}${held ? ' held' : ''}`);
        return takes;
      },
      turning: () => turning,
      turn: (right, down) => heard.push(`turn ${round(right)} ${round(down)}`),
      zoom: (by) => heard.push(`zoom ${round(by)}`),
      click: (x, y) => clicks.push(`click ${x} ${y}`),
      hold: (holding) => holds.push(holding),
      over: (point) => places.push(point ? `${point.x} ${point.y}` : 'gone'),
    });
  });

  describe('a press', () => {
    it('says when the visitor holds the canvas and when they let go, also of two fingers', () => {
      pointer('pointerdown', 200, 150);
      pointer('pointermove', 260, 150);
      pointer('pointerup', 260, 150);
      finger('pointerdown', 1, 100, 100, true);
      finger('pointerdown', 2, 200, 100);
      finger('pointerup', 1, 100, 100);
      finger('pointercancel', 2, 200, 100);

      expect(holds).toEqual([true, false, true, false]);
    });

    it('does not count the right button', () => {
      pointer('pointerdown', 200, 150, 2);

      expect(holds).toEqual([]);
    });
  });

  afterEach(() => {
    stop();
    canvas.remove();
  });

  describe('the wheel', () => {
    it('needs four notches from one car to the next', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));

      expect(heard).toEqual(['push 0.25', 'push -0.25']);
    });

    it('counts a notch as a notch in a browser that reports lines instead of pixels', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 3, deltaMode: 1, cancelable: true }));

      expect(heard).toEqual(['push 0.25']);
    });

    it('counts a notch as a notch on a Mac, which reports a tenth of a line for a slow one', () => {
      const tenth = 6554 / 65536;
      const turn = (deltaY: number, deltaMode = 0) =>
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, deltaMode, cancelable: true }));

      // Chrome and Safari count 40 pixels for a line there, and Firefox counts in lines.
      turn(tenth * 40);
      turn(tenth * -40);
      turn(tenth, 1);
      // A quick one can report more than a notch elsewhere.
      turn(tenth * 40 * 50);

      expect(heard).toEqual(['push 0.25', 'push -0.25', 'push 0.25', 'push 0.5']);
    });

    it('follows the small steps of a touchpad', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 4, cancelable: true }));

      expect(heard).toEqual(['push 0.01']);
    });

    it('leads on with a swing to the side too, as the dial suggests on a touchpad', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 100, cancelable: true }));
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: -3, deltaMode: 1, cancelable: true }));

      expect(heard).toEqual(['push 0.25', 'push -0.25']);
    });

    it('goes by the larger of its two directions, so that a crooked swing does not cancel itself', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 100, deltaY: -60, cancelable: true }));
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 60, deltaY: -100, cancelable: true }));

      expect(heard).toEqual(['push 0.25', 'push -0.25']);
    });

    it('does not scroll the page as well', () => {
      const turn = new WheelEvent('wheel', { deltaY: 100, cancelable: true });

      canvas.dispatchEvent(turn);

      expect(turn.defaultPrevented).toBe(true);
    });

    it('leaves Ctrl and the wheel to the browser, which zooms the page, as it does for a pinch on a touchpad', () => {
      const zoom = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, cancelable: true });

      canvas.dispatchEvent(zoom);

      expect(heard).toEqual([]);
      expect(zoom.defaultPrevented).toBe(false);
    });
  });

  describe('dragging', () => {
    it('upwards over the whole canvas goes two cars on, like a page that is pushed up', () => {
      pointer('pointerdown', 200, 300);
      pointer('pointermove', 200, 150);
      pointer('pointermove', 200, 0);
      pointer('pointerup', 200, 0);

      expect(heard).toEqual(['push 1', 'push 1']);
    });

    it('downwards goes back', () => {
      pointer('pointerdown', 200, 0);
      pointer('pointermove', 200, 75);

      expect(heard).toEqual(['push -0.5']);
    });

    it('to the left goes on too, like a page that is pushed aside', () => {
      pointer('pointerdown', 400, 100);
      pointer('pointermove', 300, 100);

      expect(heard).toEqual(['push 0.5']);
    });

    it('goes by the larger of its two directions, so that a crooked swipe does not cancel itself', () => {
      pointer('pointerdown', 300, 100);
      // 100 px to the left and 60 px down, and then 75 px down and 40 px to the left.
      pointer('pointermove', 200, 160);
      pointer('pointermove', 160, 235);

      expect(heard).toEqual(['push 0.5', 'push -0.5']);
    });

    it('needs a pressed button: a pointer that only passes moves nothing', () => {
      pointer('pointermove', 200, 150);
      pointer('pointerdown', 200, 150);
      pointer('pointerup', 200, 150);
      pointer('pointermove', 200, 0);

      expect(heard).toEqual([]);
    });

    it('is for the main button only', () => {
      pointer('pointerdown', 200, 300, 2);
      pointer('pointermove', 200, 0, 2);

      expect(heard).toEqual([]);
    });

    it('ends when the browser takes the finger away, for example for a gesture of its own', () => {
      pointer('pointerdown', 200, 300);
      pointer('pointercancel', 200, 300);
      pointer('pointermove', 200, 0);

      expect(heard).toEqual([]);
    });

    it('moves nothing while a page to read hides the canvas, which has no size then, and goes on after it', () => {
      for (turning of [false, true]) {
        pointer('pointerdown', 200, 300);
        size = { width: 0, height: 0 };
        pointer('pointermove', 200, 225);
        size = { width: 400, height: 300 };
        pointer('pointermove', 200, 150);
        pointer('pointerup', 200, 150);
      }

      expect(heard).toEqual(['push 0.5', 'turn 0 -0.25']);
    });

    it('stops at a second finger, so that a pinch moves nothing', () => {
      finger('pointerdown', 1, 100, 200, true);
      finger('pointerdown', 2, 300, 200);
      finger('pointermove', 1, 80, 200);
      finger('pointermove', 2, 320, 200);

      expect(heard).toEqual([]);
    });

    it('follows only the finger that started it', () => {
      finger('pointerdown', 1, 200, 300, true);
      finger('pointermove', 2, 0, 0);
      finger('pointermove', 1, 200, 150);

      expect(heard).toEqual(['push 1']);
    });

    it('waits for a new touch after a gesture of two fingers', () => {
      finger('pointerdown', 1, 100, 200, true);
      finger('pointerdown', 2, 300, 200);
      finger('pointerup', 2, 300, 200);
      finger('pointermove', 1, 100, 50);
      finger('pointerup', 1, 100, 50);
      finger('pointerdown', 3, 200, 300, true);
      finger('pointermove', 3, 200, 150);

      expect(heard).toEqual(['push 1']);
    });

    it('starts afresh with the first finger of a touch, also when the end of the last touch got lost', () => {
      finger('pointerdown', 1, 100, 200, true);
      // The browser never said that finger 1 was lifted.
      finger('pointerdown', 2, 200, 300, true);
      finger('pointermove', 2, 200, 150);

      expect(heard).toEqual(['push 1']);
    });

    it('stops where the browser takes the fingers away, to enlarge the page', () => {
      finger('pointerdown', 1, 100, 200, true);
      finger('pointerdown', 2, 300, 200);
      finger('pointercancel', 1, 100, 200);
      finger('pointercancel', 2, 300, 200);
      finger('pointermove', 1, 100, 50);
      finger('pointerdown', 3, 200, 300, true);
      finger('pointermove', 3, 200, 150);

      expect(heard).toEqual(['push 1']);
    });
  });

  describe('in the configurator', () => {
    beforeEach(() => (turning = true));

    it('turns the car with a drag, as a share of the canvas', () => {
      pointer('pointerdown', 200, 150);
      pointer('pointermove', 300, 150);
      pointer('pointermove', 300, 225);

      expect(heard).toEqual(['turn 0.25 0', 'turn 0 0.25']);
    });

    it('zooms in when the wheel turns away from the visitor, and out when it turns back', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, cancelable: true }));

      expect(heard).toEqual(['zoom 1', 'zoom -2']);
    });

    it('does not zoom with a swing to the side', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 100, deltaY: 0, cancelable: true }));

      expect(heard).toEqual(['zoom 0']);
    });

    it('zooms in when two fingers spread, and out when they pinch', () => {
      finger('pointerdown', 1, 150, 200, true);
      finger('pointerdown', 2, 250, 200);
      finger('pointermove', 2, 350, 200);
      finger('pointermove', 1, 200, 200);

      // From 100 to 200 px apart is twice as far: four notches in. Then from 200 to 150 px.
      expect(heard).toEqual(['zoom 4', 'zoom -1.66']);
    });
  });

  describe('clicks', () => {
    it('reports a press that is let go where it began, where it was on the canvas', () => {
      canvas.getBoundingClientRect = () => new DOMRect(20, 10, 400, 300);

      pointer('pointerdown', 220, 160);
      pointer('pointermove', 223, 162);
      pointer('pointerup', 223, 162);

      expect(clicks).toEqual(['click 203 152']);
    });

    it('takes a drag for no click', () => {
      pointer('pointerdown', 200, 150);
      pointer('pointermove', 200, 160);
      pointer('pointerup', 200, 150);

      expect(clicks).toEqual([]);
    });

    it('takes two fingers, another button or a press that the browser took away for no click', () => {
      finger('pointerdown', 1, 100, 200, true);
      finger('pointerdown', 2, 300, 200);
      finger('pointerup', 2, 300, 200);
      finger('pointerup', 1, 100, 200);
      pointer('pointerdown', 200, 150, 2);
      pointer('pointerup', 200, 150, 2);
      pointer('pointerdown', 200, 150);
      pointer('pointercancel', 200, 150);

      expect(clicks).toEqual([]);
    });
  });

  describe('the mouse over the canvas', () => {
    beforeEach(() => {
      canvas.getBoundingClientRect = () => new DOMRect(20, 10, 400, 300);
    });

    it('says where it is, from the corner of the canvas, and when it has left', () => {
      pointer('pointermove', 220, 160);
      pointer('pointermove', 230, 160);
      pointer('pointerleave', 500, 160);

      expect(places).toEqual(['200 150', '210 150', 'gone']);
    });

    it('says where a mouse at rest is when what lay over the canvas goes away', () => {
      // "Back to the hall" takes its card with it, and nobody moved the mouse.
      pointer('pointerenter', 220, 160);

      expect(places).toEqual(['200 150']);
    });

    it('says nothing of a finger, which has no cursor', () => {
      for (const type of ['pointerenter', 'pointermove', 'pointerleave']) {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 2,
            pointerType: 'touch',
            clientX: 220,
            clientY: 160,
          }),
        );
      }

      expect(places).toEqual([]);
    });

    // A laptop can have both, and the browser leaves the mouse where it was.
    it('says that the mouse is gone once a finger touches the canvas, until it comes again', () => {
      pointer('pointermove', 220, 160);
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', isPrimary: true }),
      );
      pointer('pointermove', 230, 160);

      expect(places).toEqual(['200 150', 'gone', '210 150']);
    });

    it('says nothing any more once nobody listens', () => {
      stop();

      pointer('pointerenter', 210, 160);
      pointer('pointermove', 220, 160);
      pointer('pointerleave', 500, 160);

      expect(places).toEqual([]);
    });
  });

  describe('the arrow keys', () => {
    it('go on with up and right, and back with down and left', () => {
      for (const name of ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft']) key(name);

      expect(heard).toEqual(['step 1', 'step 1', 'step -1', 'step -1']);
    });

    it('say when they are held down, which a keyboard repeats many times a second', () => {
      key('ArrowRight');
      const again = key('ArrowRight', { repeat: true });

      expect(heard).toEqual(['step 1', 'step 1 held']);
      expect(again.defaultPrevented).toBe(true);
    });

    it('do not scroll the page as well', () => {
      expect(key('ArrowDown').defaultPrevented).toBe(true);
    });

    it('stay with the page when the walk does not take them, for example while the hall is hidden', () => {
      takes = false;

      const down = key('ArrowDown');

      expect(heard).toEqual(['step -1']);
      expect(down.defaultPrevented).toBe(false);
    });

    it('stay with the browser when Alt, Ctrl or the command key is held: Alt and left means "back"', () => {
      const back = key('ArrowLeft', { altKey: true });
      key('ArrowRight', { ctrlKey: true });
      key('ArrowUp', { metaKey: true });

      expect(heard).toEqual([]);
      expect(back.defaultPrevented).toBe(false);
    });

    it('stay with a field while the visitor types or chooses in it', () => {
      const field = document.createElement('input');
      const list = document.createElement('select');
      document.body.append(field, list);

      key('ArrowLeft', {}, field);
      key('ArrowDown', {}, list);

      expect(heard).toEqual([]);
      field.remove();
      list.remove();
    });

    it('stay with a menu that lies open over the page, also while its button still has the focus', () => {
      const opener = document.createElement('button');
      document.body.append(opener);
      // The browser of the unit tests cannot open a menu. In a real one, e2e/hall.spec.ts does.
      const find = vi.spyOn(document, 'querySelector');
      find.mockImplementation((selector) =>
        selector === '[popover]:not([popover=manual]):popover-open' ? opener : null,
      );

      const down = key('ArrowDown', {}, opener);
      find.mockRestore();

      expect(heard).toEqual([]);
      expect(down.defaultPrevented).toBe(false);
      key('ArrowDown', {}, opener);
      expect(heard).toEqual(['step -1']);
      opener.remove();
    });

    it('lead on from a panel at the side of the page, except those that scroll it', () => {
      const { heading, close, remove } = openPanel();

      const down = key('ArrowDown', {}, heading);
      const up = key('ArrowUp', {}, heading);
      key('ArrowRight', {}, heading);

      expect([down.defaultPrevented, up.defaultPrevented]).toEqual([false, false]);
      expect(heard).toEqual(['step 1']);
      close();
      remove();
    });

    it('all lead on as soon as that panel is closed, before the focus has left it', () => {
      const { heading, close, remove } = openPanel();

      close();
      key('ArrowDown', {}, heading);

      expect(heard).toEqual(['step -1']);
      remove();
    });

    /** A panel at the side with a heading that has the focus. */
    function openPanel() {
      const panel = document.createElement('section');
      panel.setAttribute('popover', 'manual');
      let isOpen = true;
      vi.spyOn(panel, 'matches').mockImplementation(
        (selector) => selector === ':popover-open' && isOpen,
      );
      const heading = panel.appendChild(document.createElement('h2'));
      document.body.append(panel);
      return { heading, close: () => (isOpen = false), remove: () => panel.remove() };
    }

    it('leave every other key alone', () => {
      const tab = key('Tab');

      expect(heard).toEqual([]);
      expect(tab.defaultPrevented).toBe(false);
    });
  });

  it('stops listening when asked', () => {
    stop();

    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    pointer('pointerdown', 200, 300);
    pointer('pointermove', 200, 0);
    key('ArrowUp');

    expect(heard).toEqual([]);
  });
});
