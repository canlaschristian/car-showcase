import { Box3, LinearMipmapLinearFilter, PerspectiveCamera, Vector3 } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { Floor, HallFloor, MatteFloor } from './floor';
import { HALL, LAMPS, MIRROR_ONLY } from './layers';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The foot of the hall of the plan. */
const ground = () => new Box3(new Vector3(-8, 0, -68.2), new Vector3(8, 8.6, 0));

describe('Floor', () => {
  it('lies flat under the whole hall, with its mirror side up', () => {
    const floor = new Floor(ground());
    floor.mesh.updateMatrixWorld();
    const box = new Box3().setFromObject(floor.mesh);
    // A plane looks along +Z until it is laid down.
    const up = new Vector3(0, 0, 1).applyQuaternion(floor.mesh.quaternion);

    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([-8, 0, -68.2, 8, 0, 0]);
    expect(round(up.toArray())).toEqual([0, 1, 0]);
    expect(floor.mesh.name).toBe('Floor');
  });

  it('keeps smaller copies of the mirror image, which is what blurs it with distance', () => {
    const { texture } = new Floor(ground()).mesh.getRenderTarget();

    expect(texture.generateMipmaps).toBe(true);
    expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
  });

  it('draws the mirror image with 4 samples, or thin strips turn into ladders', () => {
    expect(new Floor(ground()).mesh.getRenderTarget().samples).toBe(4);
  });

  it('draws the mirror image at a share of the size of the picture', () => {
    const floor = new Floor(ground());

    floor.fit(1920, 1080, 0.5);
    expect([floor.mesh.getRenderTarget().width, floor.mesh.getRenderTarget().height]).toEqual([
      960, 540,
    ]);

    floor.fit(1265, 711, 0.25);
    expect([floor.mesh.getRenderTarget().width, floor.mesh.getRenderTarget().height]).toEqual([
      316, 178,
    ]);
  });

  it('never asks for a mirror image without pixels', () => {
    const floor = new Floor(ground());

    floor.fit(2, 1, 0.25);

    expect([floor.mesh.getRenderTarget().width, floor.mesh.getRenderTarget().height]).toEqual([
      1, 1,
    ]);
  });

  it('decides what the mirror image shows, apart from what the visitor sees', () => {
    const floor = new Floor(ground());
    const camera = new PerspectiveCamera();
    const layers = (mask: number) => [HALL, 1, MIRROR_ONLY, LAMPS].filter((l) => mask & (1 << l));

    floor.show(camera, [HALL, MIRROR_ONLY]);
    expect(layers(floor.mesh.getReflectionCamera(camera).layers.mask)).toEqual([HALL, MIRROR_ONLY]);

    floor.show(camera, [LAMPS]);
    expect(layers(floor.mesh.getReflectionCamera(camera).layers.mask)).toEqual([LAMPS]);
    expect(layers(camera.layers.mask)).toEqual([HALL]);
  });

  it('tells which layers its mirror image shows to the visitor of this camera', () => {
    const floor = new Floor(ground());
    const camera = new PerspectiveCamera();

    floor.show(camera, [MIRROR_ONLY]);

    expect(floor.mirrors(camera)).toEqual([MIRROR_ONLY]);
  });

  it('leaves tone mapping and colour space to the last pass, like everything else', () => {
    const { fragmentShader } = new Floor(ground()).mesh.material;

    expect(fragmentShader).not.toContain('tonemapping_fragment');
    expect(fragmentShader).not.toContain('colorspace_fragment');
  });

  it('gives its memory back', () => {
    const floor = new Floor(ground());
    const freed: string[] = [];
    floor.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));
    floor.mesh.material.addEventListener('dispose', () => freed.push('material'));
    floor.mesh.getRenderTarget().addEventListener('dispose', () => freed.push('mirror image'));

    floor.dispose();

    expect(freed.sort()).toEqual(['material', 'mirror image', 'shape']);
  });
});

describe('MatteFloor', () => {
  it('lies flat under the whole hall, like the polished one', () => {
    const floor = new MatteFloor(ground());
    floor.mesh.updateMatrixWorld();
    const box = new Box3().setFromObject(floor.mesh);
    const up = new Vector3(0, 0, 1).applyQuaternion(floor.mesh.quaternion);

    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([-8, 0, -68.2, 8, 0, 0]);
    expect(round(up.toArray())).toEqual([0, 1, 0]);
    expect(floor.mesh.name).toBe('Floor');
  });

  it('mirrors nothing, so the scene is not drawn a second time for it', () => {
    // As the engine sees it: a floor like any other.
    const floor: HallFloor = new MatteFloor(ground());
    const camera = new PerspectiveCamera();

    floor.fit(1920, 1080, 0.5);
    floor.show(camera, [HALL, MIRROR_ONLY]);

    expect(floor.mesh).not.toBeInstanceOf(Reflector);
    expect(floor.mirrors(camera)).toEqual([]);
  });

  it('is rough, so that the lamps leave no bright spot in it', () => {
    const { material } = new MatteFloor(ground()).mesh;

    expect(material.roughness).toBeGreaterThanOrEqual(0.85);
    expect(material.metalness).toBe(0);
  });

  it('gives its memory back', () => {
    const floor = new MatteFloor(ground());
    const freed: string[] = [];
    floor.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));
    floor.mesh.material.addEventListener('dispose', () => freed.push('material'));

    floor.dispose();

    expect(freed.sort()).toEqual(['material', 'shape']);
  });
});
