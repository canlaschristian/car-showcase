import { Box3, Object3D, Texture, Vector3 } from 'three';
import { LightWall, wallSpec } from './light-wall';
import { WallPattern } from './wall-pattern';

/** The picture of a wall, as the canvas would draw it. */
const pattern = (nameShare = 0.5): WallPattern => ({
  texture: new Texture(),
  nameShare,
  typeface: 'Mona Sans Wide',
});

/** Wall_Bay_01 as hall.glb has it: on the right, 35 cm before the brick, turned to face the middle of the hall. */
const pointOnTheRight = (written: Record<string, unknown> = { width_m: 8.8, height_m: 4.7 }) => {
  const point = new Object3D();
  point.position.set(7.65, 0, -18);
  point.rotation.y = -Math.PI / 2;
  point.userData = written;
  return point;
};

const round = (vector: Vector3) =>
  vector.toArray().map((value) => Math.round(value * 1000) / 1000 + 0);

describe('LightWall', () => {
  it('stands on the floor at its point, as wide and as high as the file says, and faces the hall', () => {
    const point = pointOnTheRight();
    const wall = new LightWall(wallSpec(point), pattern());

    point.add(wall.mesh);
    point.updateWorldMatrix(true, true);
    const box = new Box3().setFromObject(wall.mesh);

    expect(round(box.min)).toEqual([7.65, 0, -22.4]);
    expect(round(box.max)).toEqual([7.65, 4.7, -13.6]);
    // A plane faces its +Z. The file turns the point so that this is towards the middle of the hall.
    expect(round(wall.mesh.getWorldDirection(new Vector3()))).toEqual([-1, 0, 0]);
  });

  it('takes its size and brightness from the file, and those of the plan where it says none', () => {
    const planned = { widthM: 8.8, heightM: 4.7, brightness: 0.5 };

    expect(wallSpec(pointOnTheRight({ width_m: 6, height_m: 4, brightness: 0.7 }))).toEqual({
      widthM: 6,
      heightM: 4,
      brightness: 0.7,
    });
    expect(wallSpec(pointOnTheRight({}))).toEqual(planned);
    expect(wallSpec(pointOnTheRight({ width_m: 'wide', height_m: -1, brightness: null }))).toEqual(
      planned,
    );
  });

  it('glows as brightly as the file says, so that it matches its light in the hall', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight({ brightness: 0.7 })), pattern());

    expect(wall.mesh.material.uniforms['brightness'].value).toBe(0.7);
  });

  it('gives the hall the radiance of its glow: its brightness times how far it has faded up', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight({ brightness: 0.7 })), pattern());
    const dark = wall.radiance;

    wall.fade('up');
    wall.advance(550);
    const halfway = wall.radiance;
    wall.advance(550);

    expect(dark).toBe(0);
    expect(halfway).toBeCloseTo(0.35, 5);
    expect(wall.radiance).toBe(0.7);
  });

  it('is dark until it fades up', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight()), pattern());

    wall.advance(5000);

    expect(wall.open).toBe(0);
    expect(wall.moving).toBe(false);
  });

  it('fades up in 1.1 s, starting slowly and landing softly', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight()), pattern());

    wall.fade('up');
    wall.advance(110);
    const early = wall.open;
    wall.advance(440);
    const halfway = wall.open;
    wall.advance(550);

    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.1);
    expect(halfway).toBeCloseTo(0.5, 5);
    expect(wall.open).toBe(1);
    expect(wall.moving).toBe(false);
  });

  it('fades down from where it is, when it is asked to before it is fully up', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight()), pattern());
    wall.fade('up');
    wall.advance(275);

    wall.fade('down');
    expect(wall.moving).toBe(true);
    wall.advance(275);

    expect(wall.open).toBe(0);
    expect(wall.moving).toBe(false);
  });

  it('shows its brightness and its colour in the shader, without sending its picture again', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight()), pattern());
    const { uniforms } = wall.mesh.material;
    const texture = uniforms['pattern'].value as Texture;
    const version = texture.version;

    wall.color.set('#1E78D2');
    wall.fade('up');
    wall.advance(1100);

    expect(uniforms['color'].value).toBe(wall.color);
    expect(uniforms['open'].value).toBe(1);
    expect(texture.version).toBe(version);
  });

  it('takes a new picture, for a new name, and frees the old one', () => {
    const wall = new LightWall(wallSpec(pointOnTheRight()), pattern(0.4));
    const old = wall.mesh.material.uniforms['pattern'].value as Texture;
    let freed = false;
    old.addEventListener('dispose', () => (freed = true));
    const next = pattern(0.8);

    wall.usePattern(next);

    expect(wall.mesh.material.uniforms['pattern'].value).toBe(next.texture);
    expect(wall.drawn).toEqual({ nameShare: 0.8, typeface: 'Mona Sans Wide' });
    expect(freed).toBe(true);
  });

  it('frees its shape, its material and its picture', () => {
    const drawn = pattern();
    const wall = new LightWall(wallSpec(pointOnTheRight()), drawn);
    const freed: string[] = [];
    wall.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));
    wall.mesh.material.addEventListener('dispose', () => freed.push('material'));
    drawn.texture.addEventListener('dispose', () => freed.push('picture'));

    wall.dispose();

    expect(freed.sort()).toEqual(['material', 'picture', 'shape']);
  });
});
