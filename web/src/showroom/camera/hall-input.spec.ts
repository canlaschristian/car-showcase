import { listenToVisitor } from './hall-input';

describe('listenToVisitor', () => {
  let canvas: HTMLCanvasElement;
  let heard: string[];
  let stop: () => void;

  const pointer = (type: string, x: number, y: number, button = 0) =>
    canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true }));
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
    // A canvas of 400 by 300 on the page. Without a real page it would have no size.
    Object.defineProperty(canvas, 'clientWidth', { value: 400 });
    Object.defineProperty(canvas, 'clientHeight', { value: 300 });
    document.body.append(canvas);
    heard = [];
    stop = listenToVisitor(canvas, {
      push: (by) => heard.push(`push ${round(by)}`),
      step: (direction) => heard.push(`step ${direction}`),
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

    it('follows the small steps of a touchpad', () => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 4, cancelable: true }));

      expect(heard).toEqual(['push 0.01']);
    });

    it('does not scroll the page as well', () => {
      const turn = new WheelEvent('wheel', { deltaY: 100, cancelable: true });

      canvas.dispatchEvent(turn);

      expect(turn.defaultPrevented).toBe(true);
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

    it('tells the browser not to scroll or zoom the page with a finger on the canvas', () => {
      expect(canvas.style.touchAction).toBe('none');
    });
  });

  describe('the arrow keys', () => {
    it('go on with up and right, and back with down and left', () => {
      for (const name of ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft']) key(name);

      expect(heard).toEqual(['step 1', 'step 1', 'step -1', 'step -1']);
    });

    it('do not scroll the page as well', () => {
      expect(key('ArrowDown').defaultPrevented).toBe(true);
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
    expect(canvas.style.touchAction).toBe('');
  });
});
