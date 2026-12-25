import { CarView } from '../contract';
import { VIEWS } from './camera.testing';
import { TurnedCar } from './turned-car';

const side: CarView = VIEWS.find(({ code }) => code === 'side')!;
const SLUG = 'porsche-911-turbo-1975';

describe('TurnedCar', () => {
  const car = () => new TurnedCar(SLUG, side, null);
  /** Lets so many frames of 16 ms go by, and tells where the camera stood after each. */
  const glide = (turned: TurnedCar, frames = 200) => {
    const seen: number[] = [];
    for (let k = 0; k < frames && turned.advance(16); k++) {
      seen.push(turned.azimuthDeg);
    }
    return seen;
  };

  it('stands as the view is stored, until somebody turns it', () => {
    const { azimuthDeg, elevationDeg, zoom, byHand } = car();

    expect({ azimuthDeg, elevationDeg, zoom, byHand }).toEqual({
      azimuthDeg: side.azimuthDeg,
      elevationDeg: side.elevationDeg,
      zoom: 0,
      byHand: false,
    });
  });

  it('follows a finger at once', () => {
    const turned = car();
    turned.turn(20, 10, 'at once');
    turned.zoomIn(0.3, 'at once');

    expect(turned.azimuthDeg).toBe(side.azimuthDeg + 20);
    expect(turned.elevationDeg).toBe(side.elevationDeg + 10);
    expect(turned.zoom).toBe(0.3);
    expect(turned.byHand).toBe(true);
    expect(turned.advance(16)).toBe(false);
  });

  it('glides where a button sends it, first fast and then slowly, and ends exactly there', () => {
    const turned = car();
    turned.turn(15, 0, 'glide');
    const seen = [side.azimuthDeg, ...glide(turned)];
    const steps = seen.slice(1).map((at, k) => at - seen[k]);

    expect(turned.azimuthDeg).toBe(side.azimuthDeg + 15);
    // The last step ends it, and is too small to be seen.
    const last = steps.pop()!;
    expect(steps.every((step, k) => step > 0 && (k === 0 || step < steps[k - 1]))).toBe(true);
    expect(last).toBeLessThan(0.03);
    // Shorter than a flight, and long enough to follow with the eyes.
    expect(seen.length * 16).toBeGreaterThan(200);
    expect(seen.length * 16).toBeLessThan(900);
  });

  it('adds up the presses of a button that is held, wherever the glide is', () => {
    const turned = car();
    turned.turn(15, 0, 'glide');
    turned.advance(16);
    turned.turn(15, 0, 'glide');
    turned.zoomIn(0.25, 'glide');
    turned.zoomIn(0.25, 'glide');
    glide(turned);

    expect(turned.azimuthDeg).toBe(side.azimuthDeg + 30);
    expect(turned.zoom).toBe(0.5);
  });

  it('tells where it is going, before it is there', () => {
    const turned = car();
    turned.turn(15, 0, 'glide');

    expect(turned.goal).toEqual({
      azimuthDeg: side.azimuthDeg + 15,
      elevationDeg: side.elevationDeg,
      zoom: 0,
    });
  });

  it('goes on from where it is when a finger takes over from a button', () => {
    const turned = car();
    turned.turn(90, 0, 'glide');
    turned.advance(16);
    const taken = turned.azimuthDeg;
    turned.turn(-5, 0, 'at once');

    expect(turned.azimuthDeg).toBe(taken - 5);
    expect(turned.advance(16)).toBe(false);
  });

  it('keeps the limits of section 2.4 of PLAN.md: 100° to either side, 3° to 80° up, the whole zoom', () => {
    const turned = car();
    turned.turn(500, 500, 'at once');
    turned.zoomIn(9, 'at once');
    const far = turned.goal;
    turned.turn(-500, -500, 'at once');
    turned.zoomIn(-9, 'at once');

    expect(far).toEqual({ azimuthDeg: 100, elevationDeg: 80, zoom: 1 });
    expect(turned.goal).toEqual({ azimuthDeg: -100, elevationDeg: 3, zoom: 0 });
  });

  it('says in which directions it goes no further, as the visitor sees them', () => {
    // A positive angle turns towards the nose. A finger that goes to the right turns the near side to the right, and
    // the camera to its own left: towards the tail of a car whose nose points to the right.
    const turned = car();
    const start = turned.ends(1);
    turned.turn(100, 0, 'glide');
    turned.zoomIn(1, 'glide');

    expect(start).toEqual(['farther']);
    expect(turned.ends(1)).toEqual(['left', 'closer']);
    expect(turned.ends(-1)).toEqual(['right', 'closer']);

    turned.turn(-200, 80, 'glide');
    expect(turned.ends(1)).toEqual(['right', 'higher', 'closer']);
    turned.turn(100, -80, 'glide');
    expect(turned.ends(1)).toEqual(['lower', 'closer']);
  });

  it('counts the last bit before a limit as its end, because a step of a button would show nothing there', () => {
    // The three-quarter view of every car stands only half a degree above the lowest.
    const turned = new TurnedCar(SLUG, { ...side, elevationDeg: 3.5 }, null);
    const low = turned.ends(1);
    turned.turn(99.2 - side.azimuthDeg, 0, 'at once');
    turned.zoomIn(0.99, 'at once');
    const far = turned.ends(1);
    turned.turn(-2, 2, 'at once');
    turned.zoomIn(-0.9, 'at once');

    expect(low).toEqual(['lower', 'farther']);
    expect(far).toEqual(['left', 'lower', 'closer']);
    expect(turned.ends(1)).toEqual([]);
  });

  it('stands as the visitor had left it, when the page brings that back', () => {
    const turned = new TurnedCar(SLUG, side, { azimuthDeg: -31, elevationDeg: 22, zoom: 0.4 });

    expect(turned.goal).toEqual({ azimuthDeg: -31, elevationDeg: 22, zoom: 0.4 });
    expect(turned.byHand).toBe(true);
  });
});
