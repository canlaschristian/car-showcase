import {
  AdditiveBlending,
  Box3,
  Group,
  LinearMipmapLinearFilter,
  PerspectiveCamera,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ContactShadows } from './contact-shadow';
import { CarsFloor, CarsMirror, FileFloor, Floor, HallFloor, MatteFloor } from './floor';
import { HALL, LAMPS, MIRROR_ONLY } from './layers';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
/** The foot of the hall of the plan. */
const ground = () => new Box3(new Vector3(-8, 0, -68.2), new Vector3(8, 8.6, 0));
/** A shadow under a car, as the engine lays one. */
const aShadow = () =>
  new ContactShadows().lay(
    new Group(),
    new Box3(new Vector3(-0.9, 0, -2.2), new Vector3(0.9, 1.2, 2.2)),
  );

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

  it('draws joints between slabs of 4 m, as polished concrete has them', () => {
    const { uniforms } = new Floor(ground()).mesh.material;

    expect(uniforms['joints'].value).toBe(1);
    expect(uniforms['slab'].value).toBe(4);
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

  it('is dark grey concrete, rough enough that the lamps leave no bright spot in it', () => {
    const { material } = new MatteFloor(ground()).mesh;

    expect(material.color.getHexString()).toBe('34373c');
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

describe('CarsFloor', () => {
  const mirrorOf = (floor: CarsFloor) =>
    floor.mesh.getObjectByName('Floor_Mirror') as Reflector & { material: ShaderMaterial };

  it('is the matte floor, so that it is lit just like it', () => {
    const floor = new CarsFloor(ground());
    floor.mesh.updateMatrixWorld();
    // The box of the floor alone: setFromObject would add its mirror image, which lies a hair above it.
    floor.mesh.geometry.computeBoundingBox();
    const box = floor.mesh.geometry.boundingBox!.clone().applyMatrix4(floor.mesh.matrixWorld);

    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([-8, 0, -68.2, 8, 0, 0]);
    expect(floor.mesh).not.toBeInstanceOf(Reflector);
    expect(floor.mesh.name).toBe('Floor');
    expect(floor.mesh.material.color.getHexString()).toBe('34373c');
    expect(floor.mesh.material.roughness).toBe(0.9);
  });

  it('lays its mirror image 1 mm above that floor, facing up', () => {
    const floor = new CarsFloor(ground());
    const mirror = mirrorOf(floor);
    floor.mesh.updateMatrixWorld();
    const box = new Box3().setFromObject(mirror);
    const up = new Vector3(0, 0, 1).applyQuaternion(mirror.getWorldQuaternion(new Quaternion()));

    expect(mirror).toBeInstanceOf(Reflector);
    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([
      -8, 0.001, -68.2, 8, 0.001, 0,
    ]);
    expect(round(up.toArray())).toEqual([0, 1, 0]);
  });

  it('only adds its mirror image: it has no colour and no joints of its own', () => {
    const { material } = mirrorOf(new CarsFloor(ground()));

    expect(material.uniforms['color'].value.toArray()).toEqual([0, 0, 0]);
    expect(material.uniforms['joints'].value).toBe(0);
    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
  });

  it('is drawn before the shadows under the cars, so that a shadow darkens the mirror image too', () => {
    expect(mirrorOf(new CarsFloor(ground())).renderOrder).toBeLessThan(aShadow().renderOrder);
  });

  it('blurs its mirror image with distance, like the polished floor', () => {
    const target = mirrorOf(new CarsFloor(ground())).getRenderTarget();

    expect(target.texture.generateMipmaps).toBe(true);
    expect(target.texture.minFilter).toBe(LinearMipmapLinearFilter);
    expect(target.samples).toBe(4);
  });

  it('sizes its mirror image, and decides and tells what it shows, as for any floor', () => {
    const floor = new CarsFloor(ground());
    const asAnyFloor: HallFloor = floor;
    const camera = new PerspectiveCamera();

    asAnyFloor.fit(1920, 1080, 0.5);
    asAnyFloor.show(camera, [MIRROR_ONLY]);

    const target = mirrorOf(floor).getRenderTarget();
    expect([target.width, target.height]).toEqual([960, 540]);
    expect(asAnyFloor.mirrors(camera)).toEqual([MIRROR_ONLY]);
    expect(camera.layers.isEnabled(MIRROR_ONLY)).toBe(false);
  });

  it('gives its memory back, and the shape that both share once', () => {
    const floor = new CarsFloor(ground());
    const mirror = mirrorOf(floor);
    const freed: string[] = [];
    floor.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));
    floor.mesh.material.addEventListener('dispose', () => freed.push('material'));
    mirror.material.addEventListener('dispose', () => freed.push('mirror material'));
    mirror.getRenderTarget().addEventListener('dispose', () => freed.push('mirror image'));

    floor.dispose();

    expect(mirror.geometry).toBe(floor.mesh.geometry);
    expect(freed.sort()).toEqual(['material', 'mirror image', 'mirror material', 'shape']);
  });
});

describe('CarsMirror', () => {
  it('lies 1 mm above the floor that the hall brings, facing up', () => {
    const floor = new CarsMirror(ground());
    floor.mesh.updateMatrixWorld();
    const box = new Box3().setFromObject(floor.mesh);
    const up = new Vector3(0, 0, 1).applyQuaternion(floor.mesh.quaternion);

    expect(floor.mesh).toBeInstanceOf(Reflector);
    expect(floor.mesh.name).toBe('Floor_Mirror');
    expect(round([...box.min.toArray(), ...box.max.toArray()])).toEqual([
      -8, 0.001, -68.2, 8, 0.001, 0,
    ]);
    expect(round(up.toArray())).toEqual([0, 1, 0]);
  });

  it('only adds its mirror image to that floor: it has no colour and no joints of its own', () => {
    const { material } = new CarsMirror(ground()).mesh;

    expect(material.uniforms['color'].value.toArray()).toEqual([0, 0, 0]);
    expect(material.uniforms['joints'].value).toBe(0);
    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
  });

  it('is drawn before the shadows under the cars, so that a shadow darkens the mirror image too', () => {
    expect(new CarsMirror(ground()).mesh.renderOrder).toBeLessThan(aShadow().renderOrder);
  });

  it('blurs its mirror image with distance, like the polished floor', () => {
    const target = new CarsMirror(ground()).mesh.getRenderTarget();

    expect(target.texture.generateMipmaps).toBe(true);
    expect(target.texture.minFilter).toBe(LinearMipmapLinearFilter);
    expect(target.samples).toBe(4);
  });

  it('sizes its mirror image, and decides and tells what it shows, as for any floor', () => {
    const floor = new CarsMirror(ground());
    const asAnyFloor: HallFloor = floor;
    const camera = new PerspectiveCamera();

    asAnyFloor.fit(1920, 1080, 0.5);
    asAnyFloor.show(camera, [MIRROR_ONLY]);

    const target = floor.mesh.getRenderTarget();
    expect([target.width, target.height]).toEqual([960, 540]);
    expect(asAnyFloor.mirrors(camera)).toEqual([MIRROR_ONLY]);
    expect(camera.layers.isEnabled(MIRROR_ONLY)).toBe(false);
  });

  it('gives its memory back', () => {
    const floor = new CarsMirror(ground());
    const freed: string[] = [];
    floor.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));
    floor.mesh.material.addEventListener('dispose', () => freed.push('material'));
    floor.mesh.getRenderTarget().addEventListener('dispose', () => freed.push('mirror image'));

    floor.dispose();

    expect(freed.sort()).toEqual(['material', 'mirror image', 'shape']);
  });
});

describe('FileFloor', () => {
  it('adds nothing to the floor that the hall brings, and mirrors nothing', () => {
    const floor: HallFloor = new FileFloor();
    const camera = new PerspectiveCamera();

    floor.fit(1920, 1080, 0.5);
    floor.show(camera, [HALL, MIRROR_ONLY]);

    expect(floor.mesh).toBeNull();
    expect(floor.mirrors(camera)).toEqual([]);
    expect(() => floor.dispose()).not.toThrow();
  });
});
