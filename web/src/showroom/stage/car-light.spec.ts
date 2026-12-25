import { Object3D, Texture } from 'three';
import { CarLight } from './car-light';
import { LightWall, wallSpec } from './light-wall';

/** Two light walls, both open, as in the hall. */
function twoWalls() {
  const wall = () => {
    const made = new LightWall(wallSpec(new Object3D()), {
      texture: new Texture(),
      nameShare: 0.5,
      nameHeightShare: 0.2,
      typeface: 'Mona Sans Wide',
    });
    made.fade('up');
    made.advance(2000);
    return made;
  };
  return { Bay_01: wall(), Bay_02: wall() };
}

describe('CarLight', () => {
  let walls: ReturnType<typeof twoWalls>;
  let light: CarLight;
  const behind = () => [walls.Bay_01.behind, walls.Bay_02.behind];
  const goDark = (wall: LightWall) => {
    wall.fade('down');
    wall.advance(2000);
  };

  beforeEach(() => {
    walls = twoWalls();
    light = new CarLight(() => Object.entries(walls));
  });

  it('leaves the hall as bright as its file says, and lights the cars in it half as strongly as at a car', () => {
    expect([light.exposure, light.onCars]).toEqual([1, 0.5]);
  });

  it('closes the camera down by one stop at a car, and gives the cars this stop back', () => {
    light.cutTo('Bay_01');

    expect([light.exposure, light.onCars]).toEqual([0.5, 1]);
  });

  it('lets the lamps of the cars glow with an eighth of their light in the hall, where ten of them are in the picture', () => {
    const inTheHall = light.onLamps;
    light.cutTo('Bay_01');

    expect([inTheHall, light.onLamps]).toEqual([0.125, 1]);
  });

  it('goes over with the flight, the same part of the stop for each part of the way, and a car always looks the same', () => {
    light.headFor('Bay_01');
    for (const progress of [0, 0.25, 0.5, 1]) {
      light.advance(progress);

      expect(Math.log2(light.exposure)).toBeCloseTo(-progress, 10);
      expect(light.exposure * light.onCars).toBeCloseTo(0.5, 10);
    }
  });

  it('stays closed down on the way from one car to another', () => {
    light.cutTo('Bay_01');
    light.headFor('Bay_02');
    light.advance(0.4);

    expect(light.exposure).toBe(0.5);
  });

  it('goes on from where it is when the visitor turns round on the way', () => {
    light.headFor('Bay_01');
    light.advance(0.5);
    light.headFor(null);
    const turned = light.exposure;
    light.advance(1);

    expect(Math.log2(turned)).toBeCloseTo(-0.5, 10);
    expect(light.exposure).toBe(1);
  });

  it('lets the wall of the car step back with the flight, and no other', () => {
    light.headFor('Bay_01');
    light.advance(0.5);
    const halfway = behind();
    light.advance(1);

    expect(halfway).toEqual([0.5, 0]);
    expect(behind()).toEqual([1, 0]);
  });

  it('lets the wall come forward again on the way back to the hall', () => {
    light.cutTo('Bay_01');
    light.headFor(null);
    light.advance(0.25);
    const early = behind();
    light.advance(1);

    expect(early).toEqual([0.75, 0]);
    expect(behind()).toEqual([0, 0]);
  });

  it('keeps the wall of the car that the visitor leaves for another as it is while it goes dark', () => {
    light.cutTo('Bay_01');
    goDark(walls.Bay_02);

    light.headFor('Bay_02');
    walls.Bay_01.fade('down');
    light.advance(0.5);
    // Coming forward, it would shine up before it goes dark. The dark one can take its place unseen.
    expect(behind()).toEqual([1, 1]);

    walls.Bay_01.advance(2000);
    light.headFor(null);
    expect(behind()[0]).toBe(0);
  });

  it('gives a wall that comes late its place at once', () => {
    light.cutTo('Bay_02');
    const late = twoWalls().Bay_02;
    walls.Bay_02 = late;
    light.place('Bay_02', late);

    expect(late.behind).toBe(1);
  });
});
