import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { Picker, Sights } from './picker';

/** The box of a car whose middle stands so far before the camera and so far to the right of it, in metres. */
const carAt = (ahead: number, right = 0) =>
  new Box3().setFromCenterAndSize(new Vector3(right, 1.9, -ahead), new Vector3(1.8, 1.2, 4.4));

describe('Picker', () => {
  let canvas: HTMLCanvasElement;
  let sights: Sights;
  let clicked: string[];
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
      gate: null,
      cars: [{ slug: 'porsche-911-turbo-1975', box: carAt(12), wall: null }],
    };
    clicked = [];
    picker = new Picker(
      canvas,
      () => sights,
      (thing) => clicked.push(thing.thing === 'car' ? thing.slug : thing.thing),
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
});
