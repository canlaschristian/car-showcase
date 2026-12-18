/** What one notch of a mouse wheel reports, in pixels. */
const NOTCH_PX = 100;
/** A browser that counts in lines reports three of them for a notch. */
const LINE_PX = NOTCH_PX / 3;
const NOTCHES_TO_THE_NEXT_CAR = 4;
/** How many cars a drag across the whole canvas passes. */
const CARS_ACROSS_THE_CANVAS = 2;

const KEYS: Record<string, 1 | -1> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };

/** Who is moved. In the engine that is the walk through the hall. */
export interface Walker {
  /** Go this far at once. 1 is the way from one car to the next, and positive leads into the hall. */
  push(by: number): void;
  /** Glide to the next car, or to the one before. */
  step(direction: 1 | -1): void;
}

/**
 * Turns what the visitor does into moves along the hall: the wheel, a drag with the mouse or a finger, and
 * the arrow keys. Scrolling down and pushing the picture up or to the left lead into the hall, as on a page.
 *
 * @returns A function that stops the listening.
 */
export function listenToVisitor(canvas: HTMLCanvasElement, walker: Walker): () => void {
  /** Where the pressed pointer was last seen. Empty while nothing is pressed. */
  let held: { x: number; y: number } | null = null;

  const wheel = (event: WheelEvent) => {
    // Otherwise the page behind the canvas would scroll too.
    event.preventDefault();
    const perUnit =
      event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? canvas.clientHeight : 1;
    walker.push((event.deltaY * perUnit) / NOTCH_PX / NOTCHES_TO_THE_NEXT_CAR);
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) {
      return;
    }
    held = { x: event.clientX, y: event.clientY };
    // The drag goes on when the pointer leaves the canvas. Old browsers and the test browser lack this.
    if (event.pointerId !== undefined) {
      canvas.setPointerCapture?.(event.pointerId);
    }
  };
  const move = (event: PointerEvent) => {
    if (!held) {
      return;
    }
    const left = (held.x - event.clientX) / canvas.clientWidth;
    const up = (held.y - event.clientY) / canvas.clientHeight;
    held = { x: event.clientX, y: event.clientY };
    walker.push((left + up) * CARS_ACROSS_THE_CANVAS);
  };
  const release = () => (held = null);
  const key = (event: KeyboardEvent) => {
    const direction = KEYS[event.key];
    // With Alt, Ctrl or the command key an arrow belongs to the browser: Alt and left means "back".
    if (!direction || event.altKey || event.ctrlKey || event.metaKey || typesInto(event.target)) {
      return;
    }
    event.preventDefault();
    walker.step(direction);
  };

  // Without this a finger on the canvas would scroll or zoom the page, and the drag would end at once.
  canvas.style.touchAction = 'none';
  // "passive: false", because a wheel listener may otherwise not hold back the scrolling of the page.
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  window.addEventListener('keydown', key);

  return () => {
    canvas.style.touchAction = '';
    canvas.removeEventListener('wheel', wheel);
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', release);
    canvas.removeEventListener('pointercancel', release);
    window.removeEventListener('keydown', key);
  };
}

/** In a text field or a list the arrow keys move the cursor or the choice. */
function typesInto(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}
