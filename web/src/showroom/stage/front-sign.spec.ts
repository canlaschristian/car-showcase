import { Box3, Object3D, Texture, Vector3 } from 'three';
import { fitSign, FrontSign, HALO_M, signSpec } from './front-sign';

/** Sign_Front as hall.glb has it: over the gate, on the brick of the front. */
const point = (written: Record<string, unknown> = { width_m: 7, height_m: 1 }) => {
  const sign = new Object3D();
  sign.position.set(0, 9.65, 0.6);
  sign.userData = written;
  return sign;
};

describe('FrontSign', () => {
  it('hangs over the gate and faces the street, with space around its letters for their light', () => {
    const at = point();
    const sign = new FrontSign(signSpec(at), {
      texture: new Texture(),
      typeface: 'Mona Sans Wide',
    });

    at.add(sign.mesh);
    at.updateWorldMatrix(true, true);
    const box = new Box3().setFromObject(sign.mesh);

    expect(box.min.x).toBeCloseTo(-3.5 - HALO_M, 5);
    expect(box.max.x).toBeCloseTo(3.5 + HALO_M, 5);
    expect((box.min.y + box.max.y) / 2).toBeCloseTo(9.65, 5);
    // Before the brick. A plane faces its +Z, which is where the street is.
    expect(box.min.z).toBeGreaterThan(0.6);
    expect(sign.mesh.getWorldDirection(new Vector3()).z).toBeCloseTo(1, 5);
  });

  it('takes its size from the file, and that of the plan where it says none', () => {
    expect(signSpec(point({ width_m: 5, height_m: 0.8 }))).toEqual({ widthM: 5, heightM: 0.8 });
    expect(signSpec(point({}))).toEqual({ widthM: 7, heightM: 1 });
    expect(signSpec(point({ width_m: 'wide', height_m: 0 }))).toEqual({ widthM: 7, heightM: 1 });
  });

  it('frees its picture with its shape', () => {
    const texture = new Texture();
    const freed: string[] = [];
    texture.addEventListener('dispose', () => freed.push('picture'));
    const sign = new FrontSign(signSpec(point()), { texture, typeface: 'Mona Sans Wide' });
    sign.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));

    sign.dispose();

    expect(freed.sort()).toEqual(['picture', 'shape']);
  });
});

describe('fitSign', () => {
  it('fills the width of the sign with a long name', () => {
    // 600 pixels wide at a size of 100: 7 m at 128 pixels a metre are 896 pixels.
    expect(fitSign({ width: 600, height: 73 }, { width: 896, height: 128 })).toBeCloseTo(149.3, 1);
  });

  it('fills the height of the sign with a short one', () => {
    expect(fitSign({ width: 200, height: 73 }, { width: 896, height: 128 })).toBeCloseTo(175.3, 1);
  });
});
