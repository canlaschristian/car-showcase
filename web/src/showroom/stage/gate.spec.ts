import { Box3, BoxGeometry, Group, Mesh, Object3D, Vector3 } from 'three';
import { Gate } from './gate';

/** A leaf 2 m wide and 4.8 m high in the plane of the gate, whose point lies in its middle, as in hall.glb. */
function leaf(name: string, middle: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(2, 4.8, 0.06));
  mesh.name = name;
  mesh.position.set(middle, 2.4, 0.3);
  return mesh;
}

describe('Gate', () => {
  let front: Group;
  let gate: Gate;

  beforeEach(() => {
    front = new Group();
    // Not in their order, which the gate finds by their places.
    front.add(leaf('Door_03', 1), leaf('Door_01', -3), leaf('Door_04', 3), leaf('Door_02', -1));
    gate = new Gate([...front.children]);
  });

  /** Where a point of a leaf is in the closed gate, and where it is now. */
  const now = (name: string, x: number, z = 0): number[] => {
    const thing = front.getObjectByName(name) as Object3D;
    front.updateMatrixWorld(true);
    return thing
      .localToWorld(new Vector3(x, 0, z))
      .toArray()
      .map((value) => Math.round(value * 100) / 100 + 0);
  };
  /** The two edges of a leaf, the left one first, as x and z. */
  const edges = (name: string) => [now(name, -1), now(name, 1)].map(([x, , z]) => [x, z]);

  it('hangs closed where the file has it', () => {
    expect(gate.open).toBe(0);
    expect(['Door_01', 'Door_02', 'Door_03', 'Door_04'].map(edges)).toEqual([
      [
        [-4, 0.3],
        [-2, 0.3],
      ],
      [
        [-2, 0.3],
        [0, 0.3],
      ],
      [
        [0, 0.3],
        [2, 0.3],
      ],
      [
        [2, 0.3],
        [4, 0.3],
      ],
    ]);
    const corners = [...gate.box.min.toArray(), ...gate.box.max.toArray()];
    [-4, 0, 0.27, 4, 4.8, 0.33].forEach((value, k) => expect(corners[k]).toBeCloseTo(value, 5));
  });

  it('folds into the hall: the outer leaves on the wall, and the inner ones on the outer ones', () => {
    gate.open = 0.5;

    // Turned by 42°: 2 m · cos 42° = 1.49 m along the front, and 2 m · sin 42° = 1.34 m into the hall.
    expect(['Door_01', 'Door_02', 'Door_03', 'Door_04'].map(edges)).toEqual([
      [
        [-4, 0.3],
        [-2.51, -1.04],
      ],
      [
        [-2.51, -1.04],
        [-1.03, 0.3],
      ],
      [
        [1.03, 0.3],
        [2.51, -1.04],
      ],
      [
        [2.51, -1.04],
        [4, 0.3],
      ],
    ]);
  });

  it('leaves the way in free when it is open', () => {
    gate.open = 1;

    front.updateMatrixWorld(true);
    const [left, right] = [
      ['Door_01', 'Door_02'],
      ['Door_03', 'Door_04'],
    ].map((side) =>
      side.reduce(
        (box, name) => box.union(new Box3().setFromObject(front.getObjectByName(name)!)),
        new Box3(),
      ),
    );
    expect(left.max.x).toBeLessThan(-3.5);
    expect(right.min.x).toBeGreaterThan(3.5);
  });

  it('closes as it was', () => {
    gate.open = 1;
    gate.open = 0;

    expect(edges('Door_02')).toEqual([
      [-2, 0.3],
      [0, 0.3],
    ]);
    // Its street side looks at the street again.
    expect(now('Door_02', 0, 1)).toEqual([-1, 2.4, 1.3]);
  });

  it('folds with the hall, wherever that stands', () => {
    const turned = new Group();
    turned.position.set(10, 0, 5);
    turned.rotation.y = Math.PI / 2;
    turned.add(leaf('Door_01', -3), leaf('Door_02', -1));
    const other = new Gate([...turned.children]);
    turned.updateMatrixWorld(true);

    other.open = 0.5;

    // The hall's x runs along the scene's -z, and its z along the scene's x.
    turned.updateMatrixWorld(true);
    const edge = turned.getObjectByName('Door_02')!.localToWorld(new Vector3(1, 0, 0));
    expect(edge.x).toBeCloseTo(10.3, 2);
    expect(edge.z).toBeCloseTo(5 + 1.03, 2);
    // Its box is that of the closed gate.
    expect(other.box.min.z).toBeCloseTo(5, 5);
    expect(other.box.max.z).toBeCloseTo(9, 5);
  });

  it('is content with the leaves that the file has', () => {
    const one = new Group();
    one.add(leaf('Door_04', 3));
    const gateOfOne = new Gate([...one.children]);

    gateOfOne.open = 1;
    new Gate([]).open = 1;

    one.updateMatrixWorld(true);
    expect(one.children[0].localToWorld(new Vector3(1, 0, 0)).x).toBeCloseTo(4, 5);
  });
});
