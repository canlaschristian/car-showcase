import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from 'three';
import { LightBank } from './lights';

/** Three bars, 4 m apart, as the strips of three ribs. */
function bars(): Mesh[] {
  return [0, 1, 2].map((rib) => {
    const bar = new Mesh(new BoxGeometry(16, 0.07, 0.07));
    bar.position.set(0, 5, -4 * rib);
    return bar;
  });
}

const boxOf = (bank: LightBank) => {
  const box = new Box3().setFromBufferAttribute(
    bank.mesh.geometry.getAttribute('position') as BufferAttribute,
  );
  return [box.min.toArray(), box.max.toArray()].map((corner) =>
    corner.map((value) => Math.round(value * 1000) / 1000),
  );
};

const coloursOf = (bank: LightBank) => bank.mesh.geometry.getAttribute('color') as BufferAttribute;

/** The brightness of every corner of one lamp. A lamp that is on has 1 everywhere. */
function cornersOf(bank: LightBank, lamp: number, cornersOfALamp = 36): number[] {
  const colour = coloursOf(bank);
  const first = lamp * cornersOfALamp;
  const found = new Set<number>();
  for (let corner = first; corner < first + cornersOfALamp; corner++) {
    found.add(colour.getX(corner)).add(colour.getY(corner)).add(colour.getZ(corner));
  }
  return [...found];
}

describe('LightBank', () => {
  it('is one mesh, so that all lamps together cost one draw call', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    expect(bank.count).toBe(3);
    expect(bank.mesh.name).toBe('Strips');
    // A box has 12 triangles, and each triangle its own three corners.
    expect(bank.mesh.geometry.getAttribute('position').count).toBe(3 * 36);
    expect(bank.mesh.geometry.getIndex()).toBeNull();
  });

  it('leaves every lamp where it hangs in the hall', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    expect(boxOf(bank)).toEqual([
      [-8, 4.965, -8.035],
      [8, 5.035, 0.035],
    ]);
  });

  it('also when a lamp hangs inside something that was moved and turned', () => {
    const lamps = bars();
    const hall = new Group().add(...lamps);
    hall.position.set(100, 0, 0);
    hall.rotation.y = Math.PI / 2;

    const bank = new LightBank(lamps, 3.2, 'Strips');

    // A quarter turn to the left: what ran along X now runs along Z, and -Z has become -X.
    expect(boxOf(bank)).toEqual([
      [91.965, 4.965, -8],
      [100.035, 5.035, 8],
    ]);
  });

  it('reads compressed lamps, whose corners are whole numbers in an object that scales them', () => {
    // Compression stores a corner as a whole number and puts the real size into the object.
    const whole = new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(new Int16Array([0, 0, 0, 1000, 0, 0, 0, 500, 0]), 3),
    );
    const lamp = new Mesh(whole);
    lamp.scale.setScalar(0.0015);
    lamp.position.set(2, 5, -12);

    const bank = new LightBank([lamp], 2.2, 'Panels');

    expect(boxOf(bank)).toEqual([
      [2, 5, -12],
      [3.5, 5.75, -12],
    ]);
  });

  it('reads them too when the whole numbers stand for parts of one', () => {
    const parts = new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(new Int16Array([0, 0, 0, 32767, 0, 0, 0, 32767, 0]), 3, true),
    );
    const lamp = new Mesh(parts);
    lamp.scale.setScalar(4);

    expect(boxOf(new LightBank([lamp], 2.2, 'Panels'))).toEqual([
      [0, 0, 0],
      [4, 4, 0],
    ]);
  });

  it('starts with every lamp on', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    expect([0, 1, 2].map((lamp) => bank.level(lamp))).toEqual([1, 1, 1]);
    expect([0, 1, 2].map((lamp) => cornersOf(bank, lamp))).toEqual([[1], [1], [1]]);
  });

  it('switches one lamp alone', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    bank.set(1, 0);

    expect([0, 1, 2].map((lamp) => bank.level(lamp))).toEqual([1, 0, 1]);
    expect([0, 1, 2].map((lamp) => cornersOf(bank, lamp))).toEqual([[1], [0], [1]]);
  });

  it('can stand between off and on, for a lamp that fades in', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    bank.set(2, 0.25);

    expect(cornersOf(bank, 2)).toEqual([0.25]);
  });

  it('sends the new brightness to the graphics card', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');
    const sent = coloursOf(bank).version;

    bank.set(0, 0);

    expect(coloursOf(bank).version).toBeGreaterThan(sent);
  });

  it('sends nothing when the lamp already has that brightness', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');
    const sent = coloursOf(bank).version;

    bank.set(0, 1);

    expect(coloursOf(bank).version).toBe(sent);
  });

  it('is brighter than white, and only that makes it glow', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    expect(bank.mesh.material.color.toArray()).toEqual([3.2, 3.2, 3.2]);
    expect(bank.mesh.material.vertexColors).toBe(true);
  });

  describe('with a brightness for each lamp, as the lamps of a factory have it', () => {
    it('takes the colour of its brightest lamp, and gives each other lamp its share of that', () => {
      const bank = new LightBank(bars(), [3, 1.5, 0.75], 'Lamps');

      expect(bank.mesh.material.color.toArray()).toEqual([3, 3, 3]);
      expect([0, 1, 2].map((lamp) => cornersOf(bank, lamp))).toEqual([[1], [0.5], [0.25]]);
    });

    it('still switches each lamp between off, at 0, and its own brightness, at 1', () => {
      const bank = new LightBank(bars(), [3, 1.5, 0.75], 'Lamps');

      bank.set(1, 0.5);
      bank.set(2, 0);

      expect([0, 1, 2].map((lamp) => bank.level(lamp))).toEqual([1, 0.5, 0]);
      expect([0, 1, 2].map((lamp) => cornersOf(bank, lamp))).toEqual([[1], [0.25], [0]]);
    });
  });

  describe('the direction of each corner, for the painted glow', () => {
    /** Every corner with its place, its direction and the middle of its lamp. */
    const cornersWithDirections = (bank: LightBank) => {
      const places = bank.mesh.geometry.getAttribute('position');
      const directions = bank.mesh.geometry.getAttribute('normal');
      return Array.from({ length: places.count }, (_, corner) => ({
        place: new Vector3().fromBufferAttribute(places, corner),
        direction: new Vector3().fromBufferAttribute(directions, corner),
        middle: new Vector3(0, 5, -4 * Math.floor(corner / 36)),
      }));
    };

    it('points away from the middle of the lamp, at every corner', () => {
      for (const { place, direction, middle } of cornersWithDirections(
        new LightBank(bars(), 3.2, 'Strips'),
      )) {
        expect(direction.length()).toBeCloseTo(1, 5);
        expect(direction.dot(place.clone().sub(middle))).toBeGreaterThan(0);
      }
    });

    it('is the same in every triangle that shares a corner, so that the widened lamp has no cracks', () => {
      const seen = new Map<string, string>();
      for (const { place, direction } of cornersWithDirections(
        new LightBank(bars(), 3.2, 'Strips'),
      )) {
        const key = place
          .toArray()
          .map((value) => value.toFixed(4))
          .join();
        const value = direction
          .toArray()
          .map((value) => value.toFixed(4))
          .join();
        expect(seen.get(key) ?? value).toBe(value);
        seen.set(key, value);
      }
    });

    it('counts a flat side once, however many triangles it has', () => {
      // A corner of a box touches three sides. Its direction is the middle of their three directions.
      const corner = cornersWithDirections(new LightBank(bars(), 3.2, 'Strips')).find(
        ({ place }) => place.x > 7.9 && place.y > 5 && place.z > 0,
      );

      expect(corner?.direction.toArray().map((value) => Math.round(value * 1000) / 1000)).toEqual([
        0.577, 0.577, 0.577,
      ]);
    });
  });

  it('gives its memory back', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');
    const freed: string[] = [];
    bank.mesh.geometry.addEventListener('dispose', () => freed.push('geometry'));
    bank.mesh.material.addEventListener('dispose', () => freed.push('material'));

    bank.dispose();

    expect(freed).toEqual(['geometry', 'material']);
  });
});
