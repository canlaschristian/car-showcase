/** What one notch of a mouse wheel reports, in pixels. */
const NOTCH_PX = 100;
/** A browser that counts in lines reports three of them for a notch. */
const LINE_PX = NOTCH_PX / 3;
/**
 * What a slow notch reports on a Mac, in lines: a tenth of one, in the 65,536ths in which macOS counts. A quick one
 * reports more. A touchpad reports no such number, and the maps of MapLibre tell a wheel from a touchpad by it too.
 */
const MAC_NOTCH_LINES = 6554 / 65_536;
/** Browsers that count in pixels report so many of them for a line of a Mac. */
const MAC_LINE_PX = 40;
const NOTCHES_TO_THE_NEXT_CAR = 4;
/** How many cars a drag across the whole canvas passes. */
const CARS_ACROSS_THE_CANVAS = 2;
/** Two fingers that spread to twice their distance zoom as far as this many notches of the wheel. */
const NOTCHES_PER_SPREAD = 4;
/** A press that moves less than this before it is let go is a click, in CSS pixels. */
const CLICK_PX = 6;

const KEYS: Record<string, 1 | -1> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };

/** Who is moved: in the hall the walk, at a car the camera around it. */
export interface Visitor {
  /** Go this far at once along the hall. 1 is the way from one car to the next, and positive leads into the hall. */
  push(by: number): void;
  /**
   * Glide to the next car, or to the one before.
   *
   * @param held Whether the key is held down and has repeated itself.
   * @returns Whether the walk took the step. A key that it did not take stays with the page, which may scroll.
   */
  step(direction: 1 | -1, held: boolean): boolean;
  /** Whether a drag turns the car and the wheel zooms, as at a car, instead of moving along the hall. */
  turning(): boolean;
  /** A drag while turning, as a share of the canvas: positive to the right and down. */
  turn(right: number, down: number): void;
  /** Zoom while turning, in notches of the wheel: positive zooms in. */
  zoom(by: number): void;
  /** A press that was let go where it began, in CSS pixels from the top left corner of the canvas. */
  click(x: number, y: number): void;
  /** The visitor holds the canvas, with a button or a finger, or has let go of it. */
  hold(holding: boolean): void;
  /**
   * The mouse is over the canvas now, at this point in CSS pixels from its top left corner, or has left it. A finger
   * has no cursor, so nobody hears of it.
   */
  over(point: { x: number; y: number } | null): void;
}

/**
 * Turns what the visitor does into moves: the wheel, a drag with the mouse or a finger, two fingers, a click and
 * the arrow keys. In the hall, scrolling down or to the right and pushing the picture up or to the left lead into the
 * hall, as on a page. At a car a drag turns it, and the wheel or two fingers zoom.
 *
 * The page says with the style "touch-action" of the canvas what of a finger the browser keeps for itself, such as two
 * fingers that enlarge the page. Nothing of that arrives here but its end.
 *
 * @returns A function that stops the listening.
 */
export function listenToVisitor(canvas: HTMLCanvasElement, visitor: Visitor): () => void {
  /** The pointers pressed on the canvas, where each was last seen: a mouse, a pen, or each finger on a touch screen. */
  const pressed = new Map<number, { x: number; y: number }>();
  /** The pointer that drags, and where it was last seen. Empty while nothing drags. */
  let held: { id: number; x: number; y: number } | null = null;
  /** Where the press began that may become a click. Empty once it moved or another finger came. */
  let press: { id: number; x: number; y: number } | null = null;
  /** How far apart two fingers were last seen. Empty unless exactly two are pressed. */
  let spread: number | null = null;
  /** Whether a pointer is pressed, as the visitor was last told. */
  let holding = false;
  const hold = () => {
    if (holding !== pressed.size > 0) {
      holding = pressed.size > 0;
      visitor.hold(holding);
    }
  };
  /** Where a pointer is on the canvas, from its top left corner. */
  const placeOf = (event: PointerEvent) => {
    const corner = canvas.getBoundingClientRect();
    return { x: event.clientX - corner.left, y: event.clientY - corner.top };
  };

  const wheel = (event: WheelEvent) => {
    // Ctrl and the wheel zoom the page. A pinch on a touchpad comes the same way, and zooms too.
    if (event.ctrlKey) {
      return;
    }
    // Otherwise the page behind the canvas would scroll too.
    event.preventDefault();
    const perUnit =
      event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? canvas.clientHeight : 1;
    if (visitor.turning()) {
      // As in a map: the wheel turned away from the visitor zooms in.
      visitor.zoom((-event.deltaY * perUnit) / NOTCH_PX);
    } else {
      const by = goesSideways(event.deltaX, event.deltaY) ? event.deltaX : event.deltaY;
      const least = turnsAMacsWheel(by, event.deltaMode) ? 1 : 0;
      const notches = Math.max(least, Math.abs(by * perUnit) / NOTCH_PX);
      visitor.push((Math.sign(by) * notches) / NOTCHES_TO_THE_NEXT_CAR);
    }
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) {
      return;
    }
    if (event.pointerType === 'touch') {
      // The browser leaves the mouse where it was, but the visitor has let go of it.
      visitor.over(null);
    }
    // The first finger of a touch starts afresh, even if the browser never said that the last one ended.
    if (event.isPrimary) {
      pressed.clear();
    }
    pressed.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Two fingers make a gesture such as a pinch, and no drag. The walk then waits for a new touch.
    held = pressed.size === 1 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    press = pressed.size === 1 ? { ...held!, id: event.pointerId } : null;
    spread = pressed.size === 2 ? distance([...pressed.values()]) : null;
    // The drag goes on when the pointer leaves the canvas.
    canvas.setPointerCapture(event.pointerId);
    hold();
  };
  const over = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      visitor.over(event.type === 'pointerleave' ? null : placeOf(event));
    }
  };
  const move = (event: PointerEvent) => {
    over(event);
    if (pressed.has(event.pointerId)) {
      pressed.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= CLICK_PX) {
      press = null;
    }
    if (spread !== null && pressed.size === 2 && pressed.has(event.pointerId)) {
      const now = distance([...pressed.values()]);
      if (visitor.turning() && spread > 0 && now > 0) {
        visitor.zoom(Math.log2(now / spread) * NOTCHES_PER_SPREAD);
      }
      spread = now;
      return;
    }
    if (!held || event.pointerId !== held.id) {
      return;
    }
    const { clientWidth, clientHeight } = canvas;
    const sideways = goesSideways(event.clientX - held.x, event.clientY - held.y);
    const right = (event.clientX - held.x) / clientWidth;
    const lower = (event.clientY - held.y) / clientHeight;
    held = { id: held.id, x: event.clientX, y: event.clientY };
    if (clientWidth === 0 || clientHeight === 0) {
      // Another page has come and hides the canvas, while the visitor still holds it.
      return;
    }
    if (visitor.turning()) {
      visitor.turn(right, lower);
    } else {
      visitor.push(-(sideways ? right : lower) * CARS_ACROSS_THE_CANVAS);
    }
  };
  const release = (event: PointerEvent) => {
    const clicked = press?.id === event.pointerId && event.type === 'pointerup';
    pressed.delete(event.pointerId);
    hold();
    if (held && event.pointerId === held.id) {
      held = null;
    }
    spread = null;
    if (clicked) {
      press = null;
      const { x, y } = placeOf(event);
      visitor.click(x, y);
    }
  };
  const key = (event: KeyboardEvent) => {
    const direction = KEYS[event.key];
    // With Alt, Ctrl or the command key an arrow belongs to the browser: Alt and left means "back".
    if (!direction || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    if (typesInto(event.target) || isTakenByWhatIsOpen(event)) {
      return;
    }
    // Only a step that the walk takes is kept from the page. Behind another page, the arrows scroll it.
    if (visitor.step(direction, event.repeat)) {
      event.preventDefault();
    }
  };

  // "passive: false", because a wheel listener may otherwise not hold back the scrolling of the page.
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  // A mouse at rest comes over the canvas too, when what lay on top of it goes away.
  canvas.addEventListener('pointerenter', over);
  canvas.addEventListener('pointerleave', over);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  window.addEventListener('keydown', key);

  return () => {
    canvas.removeEventListener('wheel', wheel);
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerenter', over);
    canvas.removeEventListener('pointerleave', over);
    canvas.removeEventListener('pointerup', release);
    canvas.removeEventListener('pointercancel', release);
    window.removeEventListener('keydown', key);
  };
}

/**
 * Whether a movement goes further to the side than up or down. Only the larger one of the two leads along the hall: a
 * swipe to the left leads on and one down leads back, so a crooked swipe would cancel itself if both counted.
 */
function goesSideways(across: number, down: number): boolean {
  return Math.abs(across) > Math.abs(down);
}

/** Whether the wheel of a mouse on a Mac reports this. */
function turnsAMacsWheel(by: number, deltaMode: number): boolean {
  return (deltaMode === 1 ? by : by / MAC_LINE_PX) % MAC_NOTCH_LINES === 0;
}

/** The distance between two points on the screen. */
function distance([one, other]: { x: number; y: number }[]): number {
  return Math.hypot(one.x - other.x, one.y - other.y);
}

/**
 * A menu over the page has the keys, also while the focus is still on the button that opened it. A panel at its side,
 * which stays open until somebody closes it, has only those that scroll it, and only while the focus is in it.
 */
function isTakenByWhatIsOpen({ key, target }: KeyboardEvent): boolean {
  const scrolls = key === 'ArrowUp' || key === 'ArrowDown';
  const around = target instanceof Element ? target.closest('[popover]') : null;
  return (
    document.querySelector('[popover]:not([popover=manual]):popover-open') !== null ||
    (scrolls && around !== null && around.matches(':popover-open'))
  );
}

/** In a text field or a list the arrow keys move the cursor or the choice. */
function typesInto(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}
