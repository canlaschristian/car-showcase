import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { Goal } from '../contract';
import { Picker, Sights } from './picker';

/** The box of a car whose middle stands so far before the camera and so far to the right of it, in metres. */
const carAt = (ahead: number, right = 0) =>
  new Box3().setFromCenterAndSize(new Vector3(right, 1.9, -ahead), new Vector3(1.8, 1.2, 4.4));

describe('Picker', () => {
  let canvas: HTMLCanvasElement;
  let sights: Sights;
  let clicked: string[];
  /** What a click would have opened, each time that this has changed. */
  let pointed: (string | null)[];
  let picker: Picker;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    // The camera stands in the middle of the hall and looks along it, so the middle of the canvas shows what is ahead.
    const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 200);
    camera.position.set(0, 1.9, 0);
    camera.updateMatrixWorld();
    sights = {
      camera,
      canvasSize: { width: 1280, height: 720 },
      rig: 'hall',
      atCar: null,
      held: false,
      passes: false,
      gate: null,
      cars: [{ slug: 'porsche-911-turbo-1975', box: carAt(12), wall: null }],
    };
    clicked = [];
    pointed = [];
    const inShort = (goal: Goal) => (goal.thing === 'car' ? goal.slug : goal.thing);
    picker = new Picker(
      canvas,
      () => sights,
      (goal) => clicked.push(inShort(goal)),
      (goal) => pointed.push(goal && inShort(goal)),
    );
  });

  it('takes the nearer one of two cars that stand one behind the other, in whatever order they came', () => {
    const behind = { slug: 'bmw-m3-1986', box: carAt(22), wall: null };

    sights = { ...sights, cars: [behind, ...sights.cars] };
    picker.pick(640, 360);
    sights = { ...sights, cars: [...sights.cars].reverse() };
    picker.pick(640, 360);

    expect(clicked).toEqual(['porsche-911-turbo-1975', 'porsche-911-turbo-1975']);
  });

  it('meets no car that is still on its way, and nothing while the canvas is hidden', () => {
    picker.over({ x: 640, y: 360 });
    const cursors = [canvas.style.cursor];

    for (const now of [
      { ...sights, cars: [{ slug: 'bmw-m3-1986', box: null, wall: null }] },
      { ...sights, canvasSize: null },
    ]) {
      sights = now;
      picker.pick(640, 360);
      picker.showHand();
      cursors.push(canvas.style.cursor);
    }

    expect(clicked).toEqual([]);
    expect(cursors).toEqual(['pointer', 'grab', 'grab']);
  });

  it('writes the cursor only when the hand changes, because it is asked in every frame', () => {
    picker.over({ x: 640, y: 360 });
    canvas.style.cursor = 'help';
    picker.showHand();
    const cursors = [canvas.style.cursor];
    sights = { ...sights, held: true };
    picker.showHand();
    cursors.push(canvas.style.cursor);

    expect(cursors).toEqual(['help', 'grabbing']);
  });

  describe('says what a click would open', () => {
    const [ofThePorsche, ofTheBmw, beside] = [640, 1075, 20];

    beforeEach(() => {
      const bmw = { slug: 'bmw-m3-1986', box: carAt(12, 5), wall: null };
      sights = { ...sights, cars: [...sights.cars, bmw] };
    });

    it('where the mouse is, once for each change', () => {
      for (const x of [beside, ofThePorsche, ofThePorsche + 9, ofTheBmw, beside]) {
        picker.over({ x, y: 360 });
        // It is asked in every frame.
        picker.showHand();
      }

      expect(pointed).toEqual(['porsche-911-turbo-1975', 'bmw-m3-1986', null]);
    });

    it('when something comes under a mouse at rest', () => {
      const { cars } = sights;
      sights = { ...sights, cars: [] };
      picker.over({ x: ofThePorsche, y: 360 });
      const before = [...pointed];

      sights = { ...sights, cars };
      picker.showHand();

      expect([before, pointed]).toEqual([[], ['porsche-911-turbo-1975']]);
    });

    it('but nothing while the visitor drags, and nothing once the mouse has left', () => {
      picker.over({ x: ofThePorsche, y: 360 });
      sights = { ...sights, held: true };
      picker.showHand();
      sights = { ...sights, held: false };
      picker.showHand();
      picker.over(null);

      expect(pointed).toEqual(['porsche-911-turbo-1975', null, 'porsche-911-turbo-1975', null]);
    });

    // A click opens it all the same, so the hand still points.
    it('but nothing of what only passes by under it, until the camera is almost there', () => {
      sights = { ...sights, passes: true };
      picker.over({ x: ofThePorsche, y: 360 });
      const onTheWay = [canvas.style.cursor, ...pointed];

      sights = { ...sights, passes: false };
      picker.showHand();

      expect([onTheWay, pointed]).toEqual([['pointer'], ['porsche-911-turbo-1975']]);
    });

    it('and never the car at which the camera stands already', () => {
      sights = { ...sights, rig: 'at-car', atCar: 'porsche-911-turbo-1975' };

      for (const x of [ofThePorsche, ofTheBmw]) {
        picker.over({ x, y: 360 });
      }

      expect(pointed).toEqual(['bmw-m3-1986']);
    });

    it('and on the street the gate', () => {
      sights = { ...sights, rig: 'entrance', gate: carAt(12) };

      picker.over({ x: ofThePorsche, y: 360 });

      expect(pointed).toEqual(['doors']);
    });
  });
});
