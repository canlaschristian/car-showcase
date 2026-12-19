import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderLib,
  Vector3,
  WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from 'three';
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

/** The colour of every corner of one lamp, as red, green and blue, rounded. A lamp has one colour. */
function colourOf(bank: LightBank, lamp: number, cornersOfALamp = 36): string[] {
  const colour = coloursOf(bank);
  const first = lamp * cornersOfALamp;
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  const found = new Set<string>();
  for (let corner = first; corner < first + cornersOfALamp; corner++) {
    found.add([colour.getX(corner), colour.getY(corner), colour.getZ(corner)].map(round).join(' '));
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

  describe('with a colour for each lamp, as warm and cold lamps have it', () => {
    /** The light of a lamp of 3000 K, as bright as white light: hall.py writes it so. */
    const warm = [1.17, 0.98, 0.7] as const;
    const white = [1, 1, 1] as const;

    it('gives each lamp its own colour, times its share of the brightest lamp', () => {
      const bank = new LightBank(bars(), [3, 1.5, 0.75], 'Lamps', [warm, white, warm]);

      expect([0, 1, 2].map((lamp) => colourOf(bank, lamp))).toEqual([
        ['1.17 0.98 0.7'],
        ['0.5 0.5 0.5'],
        ['0.2925 0.245 0.175'],
      ]);
    });

    it('keeps the colour of a lamp that is switched', () => {
      const bank = new LightBank(bars(), [3, 1.5, 0.75], 'Lamps', [warm, white, warm]);

      bank.set(0, 0.5);

      expect(colourOf(bank, 0)).toEqual(['0.585 0.49 0.35']);
    });

    it('gives the shapes that follow it only the brightness of each lamp', () => {
      const colours = new Float32BufferAttribute(new Float32Array(3 * 2 * 3), 3);

      new LightBank(bars(), [3, 1.5, 0.75], 'Lamps', [warm, white, warm]).follow(
        colours,
        [0, 2, 4].map((first) => ({ first, count: 2 })),
      );

      expect(Array.from(colours.array.slice(0, 6))).toEqual([1, 1, 1, 1, 1, 1]);
    });
  });

  describe('the beam of each lamp', () => {
    /** A spot of the hall that shines straight down, in a cone of 40° with a soft edge, as a key does. */
    const down = { axis: new Vector3(0, -1, 0), cosHalf: Math.cos(Math.PI / 9), blend: 0.5 };
    /** What a corner of the bank carries, rounded. */
    const carried = (bank: LightBank, name: string, corner: number) => {
      const attribute = bank.mesh.geometry.getAttribute(name) as BufferAttribute;
      return Array.from(
        { length: attribute.itemSize },
        (_, index) => Math.round(attribute.getComponent(corner, index) * 1000) / 1000 + 0,
      );
    };
    /** The vertex shader of the bank, as Three.js would compile it. */
    const compiled = (bank: LightBank) => {
      const shader = {
        vertexShader: ShaderLib.basic.vertexShader,
        fragmentShader: ShaderLib.basic.fragmentShader,
        uniforms: {},
      } as unknown as WebGLProgramParametersWithUniforms;
      bank.mesh.material.onBeforeCompile(shader, {} as WebGLRenderer);
      return shader.vertexShader;
    };

    it('gives every corner of a lamp the middle of its lamp, from where a camera sees it', () => {
      const bank = new LightBank(bars(), 3, 'Lamps');

      expect(carried(bank, 'lampCentre', 36 + 5)).toEqual([0, 5, -4]);
    });

    it('gives every corner the axis of its lamp, the cosine of half its cone and how soft its edge is', () => {
      const bank = new LightBank(bars(), 3, 'Lamps', [], [down, null, null]);

      expect(carried(bank, 'lampAxis', 7)).toEqual([0, -1, 0]);
      expect(carried(bank, 'lampCone', 7)).toEqual([0.94, 0.5]);
    });

    it('lets a lamp without a beam glow the same to every side', () => {
      const bank = new LightBank(bars(), 3, 'Lamps', [], [down, null, null]);

      expect(carried(bank, 'lampAxis', 36)).toEqual([0, 0, 0]);
      expect(carried(bank, 'lampCone', 36)).toEqual([0, 0]);
    });

    it('dims a lamp seen from outside its beam, with the curve of a spot of Cycles', () => {
      const shader = compiled(new LightBank(bars(), 3, 'Lamps', [], [down, null, null]));

      // After Three.js has given the corner its colour, and seen from the camera of each picture.
      expect(shader.indexOf('vColor *= lampBeam()')).toBeGreaterThan(
        shader.indexOf('#include <color_vertex>'),
      );
      expect(shader).toContain('cameraPosition');
      expect(shader).toContain('edge * edge * ( 3.0 - 2.0 * edge )');
    });

    it('hands out the beam of a lamp, for another shape of the lamps', () => {
      const bank = new LightBank(bars(), 3, 'Lamps', [], [down, null, null]);

      const { centre, axis, cone } = bank.beamOf(0);

      expect([
        centre.toArray(),
        axis.toArray(),
        cone.map((value) => Math.round(value * 100) / 100),
      ]).toEqual([
        [0, 5, 0],
        [0, -1, 0],
        [0.94, 0.5],
      ]);
    });

    it('stops at the start when the shader of Three.js has changed and its colour step is gone', () => {
      const bank = new LightBank(bars(), 3, 'Lamps');
      const shader = { vertexShader: 'void main() {}', fragmentShader: '', uniforms: {} };

      expect(() =>
        bank.mesh.material.onBeforeCompile(
          shader as unknown as WebGLProgramParametersWithUniforms,
          {} as WebGLRenderer,
        ),
      ).toThrow(/color_vertex/);
    });
  });

  it('hands out the corners of a lamp, where it hangs in the hall', () => {
    const bank = new LightBank(bars(), 3.2, 'Strips');

    const corners = bank.cornersOf(2);

    // A box has 12 triangles, and each triangle its own three corners.
    expect(corners).toHaveLength(36);
    const box = new Box3().setFromPoints(corners);
    expect(
      [box.min.toArray(), box.max.toArray()].map((corner) =>
        corner.map((value) => Math.round(value * 1000) / 1000),
      ),
    ).toEqual([
      [-8, 4.965, -8.035],
      [8, 5.035, -7.965],
    ]);
  });

  describe('another shape of its lamps, such as their glow', () => {
    /** Two corners for each of the three lamps. */
    const shape = () => new Float32BufferAttribute(new Float32Array(3 * 2 * 3), 3);
    const twoEach = [0, 2, 4].map((first) => ({ first, count: 2 }));
    /** The colours of each lamp's corners in that shape. */
    const levelsIn = (colours: Float32BufferAttribute) =>
      [0, 1, 2].map((lamp) => [
        ...new Set(Array.from(colours.array.slice(lamp * 6, lamp * 6 + 6))),
      ]);

    it('gets the brightness of each lamp', () => {
      const colours = shape();

      new LightBank(bars(), [3, 1.5, 0.75], 'Lamps').follow(colours, twoEach);

      expect(levelsIn(colours)).toEqual([[1], [0.5], [0.25]]);
    });

    it('follows a lamp that is switched, and sends that to the graphics card', () => {
      const bank = new LightBank(bars(), [3, 1.5, 0.75], 'Lamps');
      const colours = shape();
      bank.follow(colours, twoEach);
      const sent = colours.version;

      bank.set(1, 0);

      expect(levelsIn(colours)).toEqual([[1], [0], [0.25]]);
      expect(colours.version).toBeGreaterThan(sent);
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
