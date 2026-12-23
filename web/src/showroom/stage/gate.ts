import { Box3, MathUtils, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';

/** How far the leaves have turned when the gate is open, in degrees: folded, but not quite flat. */
const OPEN_DEG = 84;

const UP = new Vector3(0, 1, 0);

/** A leaf as it hangs in the closed gate, in the directions of the hall. */
interface Leaf {
  thing: Object3D;
  /** Where the file put it, and how it was turned. */
  place: Vector3;
  turned: Quaternion;
  /** The edge that it hangs on, which is the one nearer to the wall. */
  hinge: Vector3;
  widthM: number;
}

/**
 * The glass gate in the front of the hall (docs/hall-brief.md). Its leaves fold into the hall, as the gates of old
 * workshops do: on each side the first leaf hangs on the wall and turns on that edge. The second hangs on the first and
 * turns the other way, so that its free edge stays in the line of the closed gate. Open, the leaves of each side stand
 * together at the wall, and the whole width is free.
 */
export class Gate {
  /** The box of the closed gate, in the scene. Empty without leaves. */
  readonly box = new Box3();
  /** The leaves on the left and on the right, each side from its wall to the middle. */
  private readonly sides: { inwards: 1 | -1; leaves: Leaf[] }[];
  private share = 0;

  /**
   * @param leaves The leaves of the closed gate, all in one part of the scene, whose x runs along the front and whose z
   *   points to the street. Their points may lie anywhere: a compressed file moves them to the middle of the leaf.
   */
  constructor(leaves: readonly Object3D[]) {
    const measured = leaves.map((thing) => ({ thing, box: boxIn(thing) }));
    for (const { thing, box } of measured) {
      this.box.union(box.clone().applyMatrix4(thing.parent?.matrixWorld ?? new Matrix4()));
    }
    const middle = (box: Box3) => (box.min.x + box.max.x) / 2;
    this.sides = ([1, -1] as const).map((inwards) => ({
      inwards,
      leaves: measured
        .filter(({ box }) => (inwards === 1 ? middle(box) < 0 : middle(box) >= 0))
        .sort((one, other) => inwards * (middle(one.box) - middle(other.box)))
        .map(({ thing, box }) => ({
          thing,
          place: thing.position.clone(),
          turned: thing.quaternion.clone(),
          hinge: new Vector3(inwards === 1 ? box.min.x : box.max.x, 0, (box.min.z + box.max.z) / 2),
          widthM: box.max.x - box.min.x,
        })),
    }));
  }

  /** How far the gate is open: 0 is closed, 1 is folded away. */
  get open(): number {
    return this.share;
  }

  set open(share: number) {
    if (share === this.share) {
      return;
    }
    this.share = share;
    const angle = MathUtils.degToRad(OPEN_DEG * share);
    for (const { inwards, leaves } of this.sides) {
      const hinge = new Vector3();
      leaves.forEach((leaf, k) => {
        // The first leaf of a side hangs where it hung. Each next one hangs on the free edge of the one before.
        if (k === 0) {
          hinge.copy(leaf.hinge);
        }
        const intoTheHall = k % 2 === 0;
        const turn = new Quaternion().setFromAxisAngle(
          UP,
          inwards * (intoTheHall ? angle : -angle),
        );
        leaf.thing.quaternion.copy(turn).multiply(leaf.turned);
        leaf.thing.position.copy(leaf.place).sub(leaf.hinge).applyQuaternion(turn).add(hinge);
        hinge.x += inwards * leaf.widthM * Math.cos(angle);
        hinge.z += (intoTheHall ? -1 : 1) * leaf.widthM * Math.sin(angle);
      });
    }
  }
}

/** The box around a thing, in the directions of what holds it. */
function boxIn(thing: Object3D): Box3 {
  thing.updateWorldMatrix(true, true);
  const toHolder = (thing.parent?.matrixWorld ?? new Matrix4()).clone().invert();
  const box = new Box3();
  thing.traverse((part) => {
    if (part instanceof Mesh) {
      part.geometry.computeBoundingBox();
      const own = part.geometry.boundingBox as Box3;
      box.union(own.clone().applyMatrix4(toHolder.clone().multiply(part.matrixWorld)));
    }
  });
  return box;
}
