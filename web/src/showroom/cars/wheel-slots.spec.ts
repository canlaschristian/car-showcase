import { Box3, Matrix4, Mesh, MeshStandardMaterial, Object3D, Texture, Vector3 } from 'three';
import { madeUpCarOnRims, madeUpRim, watchFreed } from '../stage/made-up-car.testing';
import { RimSupply, WheelSlots } from './wheel-slots';

const MESH = 'rims/mesh/v1/rim.glb';
const TURBO = 'rims/turbo/v1/rim.glb';
const WHEELS = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];

/** A promise and the hand that keeps it, for what comes later. */
function later<T>() {
  let keep!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (keep = resolve));
  return { promise, keep };
}

/** Where a part lies, seen from an object that holds it, such as a wheel. */
function seenFrom(frame: Object3D, part: Object3D): Matrix4 {
  frame.updateWorldMatrix(true, true);
  part.updateWorldMatrix(true, false);
  return frame.matrixWorld.clone().invert().multiply(part.matrixWorld);
}

/** The box of a mesh, seen from a wheel, in millimetres. */
function boxIn(wheel: Object3D, mesh: Mesh): number[] {
  mesh.geometry.computeBoundingBox();
  const box = new Box3().copy(mesh.geometry.boundingBox!).applyMatrix4(seenFrom(wheel, mesh));
  return [...box.min.toArray(), ...box.max.toArray()].map((value) => Math.round(value * 1000));
}

/** Where the middle of a rim's outer face lies along X, seen from its wheel, in millimetres. */
function outerFace(wheel: Object3D, mesh: Mesh): number {
  mesh.geometry.computeBoundingBox();
  const face = new Vector3(mesh.geometry.boundingBox!.max.x, 0, 0);
  return Math.round(face.applyMatrix4(seenFrom(wheel, mesh)).x * 1000);
}

describe('WheelSlots', () => {
  let car: Object3D;
  let fetched: string[];
  let prepared: Object3D[];
  let changes: number;
  let supply: RimSupply;

  const wheel = (name: string) => car.getObjectByName(name)!;
  const own = (name: string) => car.getObjectByName(name.replace('Wheel_', 'Rim_')) as Mesh;
  /** The meshes of the rims that the wheel took from a file, shown or not. */
  const taken = (name: string, file = MESH) => {
    const meshes: Mesh[] = [];
    wheel(name)
      .getObjectByName(file)
      ?.traverse((part) => {
        if (part instanceof Mesh) meshes.push(part);
      });
    return meshes;
  };
  const shown = (part: Object3D) => {
    for (let at: Object3D | null = part; at; at = at.parent) {
      if (!at.visible) return false;
    }
    return true;
  };

  beforeEach(() => {
    car = madeUpCarOnRims();
    fetched = [];
    prepared = [];
    changes = 0;
    supply = {
      fetch: (file) => {
        fetched.push(file);
        return Promise.resolve(madeUpRim());
      },
      prepare: (rim) => {
        prepared.push(rim);
        return Promise.resolve();
      },
      changed: () => changes++,
    };
  });

  it("puts the rim of a file on all four wheels, as large as the car's own, and hides those", async () => {
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    await slots.settled();

    for (const name of WHEELS) {
      const [rim] = taken(name);
      expect(shown(rim), name).toBe(true);
      expect(boxIn(wheel(name), rim), name).toEqual(boxIn(wheel(name), own(name)));
      expect(shown(own(name)), name).toBe(false);
    }
    expect(shown(car.getObjectByName('Tyre_FL')!)).toBe(true);
    expect(slots.shown).toBe(MESH);
  });

  it('turns the rim round on the right-hand wheels, so that its outer face always looks out', async () => {
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    await slots.settled();

    expect(WHEELS.map((name) => outerFace(wheel(name), taken(name)[0]))).toEqual([
      106, -106, 106, -106,
    ]);
  });

  it('fetches a file once and gets it ready for the graphics card before it shows it', async () => {
    const ready = later<void>();
    supply.prepare = (rim) => {
      prepared.push(rim);
      return ready.promise;
    };
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    slots.fit(MESH);
    await Promise.resolve();
    await Promise.resolve();

    expect(fetched).toEqual([MESH]);
    expect(prepared).toHaveLength(1);
    expect(shown(own('Wheel_FL'))).toBe(true);
    expect(taken('Wheel_FL').some(shown)).toBe(false);

    ready.keep();
    await slots.settled();

    expect(shown(own('Wheel_FL'))).toBe(false);
    expect(changes).toBe(1);
  });

  it('shows the car\'s own rims again for "self", and the fetched ones again at once, without fetching', async () => {
    const slots = new WheelSlots(car, supply);
    slots.fit(MESH);
    await slots.settled();

    slots.fit('self');

    expect(WHEELS.every((name) => shown(own(name)))).toBe(true);
    expect(WHEELS.some((name) => taken(name).some(shown))).toBe(false);
    expect(slots.shown).toBe('self');

    slots.fit(MESH);

    expect(WHEELS.every((name) => taken(name).every(shown))).toBe(true);
    expect(fetched).toEqual([MESH]);
    expect(changes).toBe(3);
  });

  it('shows only the rim that was chosen last, when another comes later', async () => {
    const mesh = later<Object3D | null>();
    supply.fetch = (file) => {
      fetched.push(file);
      return file === MESH ? mesh.promise : Promise.resolve(madeUpRim());
    };
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    slots.fit(TURBO);
    await slots.settled();
    mesh.keep(madeUpRim());
    await new Promise((resolve) => setTimeout(resolve));

    expect(taken('Wheel_FL', TURBO).every(shown)).toBe(true);
    expect(taken('Wheel_FL', MESH).some(shown)).toBe(false);
    expect(slots.shown).toBe(TURBO);
  });

  it('waits for a rim that is still coming, so that a car can come with its rims on', async () => {
    const mesh = later<Object3D | null>();
    supply.fetch = () => mesh.promise;
    const slots = new WheelSlots(car, supply);
    slots.fit(MESH);
    let settled = false;
    void slots.settled().then(() => (settled = true));
    await Promise.resolve();

    expect(settled).toBe(false);

    mesh.keep(madeUpRim());
    await slots.settled();

    expect(settled).toBe(true);
  });

  it("keeps the car's own rims when a file does not come, and fetches it again only when the page tries again", async () => {
    supply.fetch = (file) => {
      fetched.push(file);
      return Promise.resolve(null);
    };
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    await slots.settled();

    expect(WHEELS.every((name) => shown(own(name)))).toBe(true);
    expect(slots.shown).toBe('self');

    // Each change of an option fits the rims again: the file would be reported each time.
    slots.fit(MESH);
    await slots.settled();

    expect(fetched).toEqual([MESH]);

    slots.retry();
    await slots.settled();

    expect(fetched).toEqual([MESH, MESH]);
  });

  it('fetches a file again after "Try again", also when other rims were chosen since it did not come', async () => {
    supply.fetch = (file) => {
      fetched.push(file);
      return Promise.resolve(null);
    };
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    await slots.settled();
    // The visitor goes back to the car's own rims, presses "Try again" and chooses the file once more.
    slots.fit('self');
    slots.retry();
    slots.fit(MESH);
    await slots.settled();

    expect(fetched).toEqual([MESH, MESH]);
  });

  it("mirrors the picture of light that the car's own rims mirror", async () => {
    const light = new Texture();
    const metal = own('Wheel_FL').material as MeshStandardMaterial;
    metal.envMap = light;
    metal.envMapIntensity = 0.8;
    const slots = new WheelSlots(car, supply);

    slots.fit(MESH);
    await slots.settled();

    const material = taken('Wheel_FL')[0].material as MeshStandardMaterial;
    expect(material.envMap).toBe(light);
    expect(material.envMapIntensity).toBe(0.8);
  });

  it('gives a rim that comes after its car was freed back at once, and gets nothing ready for it', async () => {
    const rim = madeUpRim();
    const freed = watchFreed(rim);
    const mesh = later<Object3D | null>();
    supply.fetch = () => mesh.promise;
    const slots = new WheelSlots(car, supply);
    slots.fit(MESH);

    slots.dispose();
    mesh.keep(rim);
    await slots.settled();
    await new Promise((resolve) => setTimeout(resolve));

    expect(prepared).toEqual([]);
    expect(freed.sort()).toEqual(['material Rim_Metal', 'picture of Rim_Metal', 'shape ']);
    expect(taken('Wheel_FL')).toEqual([]);
  });

  it('leaves a wheel without rims of its own as it is, because it cannot measure them, and says so', async () => {
    const whole = new WheelSlots(car, supply).fit('self');
    car.getObjectByName('Wheel_FL')!.clear();
    const slots = new WheelSlots(car, supply);

    const answer = slots.fit(MESH);
    await slots.settled();

    expect([whole, answer]).toEqual([true, false]);
    expect(taken('Wheel_FL')).toEqual([]);
    expect(taken('Wheel_RR')).toHaveLength(1);
  });
});
