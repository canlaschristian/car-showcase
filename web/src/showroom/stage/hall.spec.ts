import {
  BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three';
import { Hall } from './hall';
import { LAMPS } from './layers';
import { madeUpBakedHall, madeUpHall, without } from './made-up-hall.testing';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);
const meshesIn = (root: Object3D) => {
  const found: Mesh[] = [];
  root.traverse((thing) => {
    if (thing instanceof Mesh) found.push(thing);
  });
  return found;
};
/** Where a camera turned like this looks. A camera looks along its own -Z. */
const lookOf = (turn: Quaternion) => new Vector3(0, 0, -1).applyQuaternion(turn).toArray();
/** What the graphics card is asked to draw: a hidden mesh costs nothing. */
const drawnIn = (root: Object3D) => {
  const found: Mesh[] = [];
  root.traverseVisible((thing) => {
    if (thing instanceof Mesh) found.push(thing);
  });
  return found;
};
/** One kind of lamps of a hall, by the name of its mesh: "Strips", "Panels" or "Lamps". */
const bank = (hall: Hall, name: string) => hall.lamps.find((lamps) => lamps.mesh.name === name)!;
/** The material of a part of a hall. */
const materialOf = (hall: Hall, name: string) =>
  (hall.root.getObjectByName(name) as Mesh).material as MeshStandardMaterial;

describe('Hall', () => {
  let missing: string[];
  const build = (file: Group = madeUpHall()) => new Hall(file, (name) => missing.push(name));

  beforeEach(() => (missing = []));

  describe('what is drawn', () => {
    it('needs six draw calls instead of 28, because all strips are one mesh and all panels another', () => {
      expect(meshesIn(madeUpHall())).toHaveLength(28);

      expect(
        drawnIn(build().root)
          .map((mesh) => mesh.name)
          .sort(),
      ).toEqual(['Gable_End', 'Gable_Front', 'Hall_Ribs', 'Hall_Shell', 'Panels', 'Strips']);
      expect(missing).toEqual([]);
    });

    it('still knows each of the 18 strips and each of the six panels', () => {
      const hall = build();

      expect(hall.lamps.map((lamps) => `${lamps.mesh.name} ${lamps.count}`)).toEqual([
        'Strips 18',
        'Panels 6',
      ]);
      expect(hall.baked).toBeNull();
    });

    it('numbers the strips from the doors, whatever their order in the file', () => {
      const file = madeUpHall();
      const strip7 = file.getObjectByName('Strip_07')!;
      file.remove(strip7).children.unshift(strip7);
      strip7.parent = file;
      const strips = bank(build(file), 'Strips');

      strips.set(6, 0);

      const places = strips.mesh.geometry.getAttribute('position');
      const colours = strips.mesh.geometry.getAttribute('color') as BufferAttribute;
      const dark = new Set<number>();
      for (let corner = 0; corner < places.count; corner++) {
        if (colours.getX(corner) === 0) dark.add(Math.round(places.getZ(corner)));
      }
      // The seventh rib stands 24 m behind the doors.
      expect([...dark]).toEqual([-24]);
    });

    it('makes the strips brighter than the panels: 3.2 and 2.2', () => {
      const hall = build();

      expect(bank(hall, 'Strips').mesh.material.color.r).toBe(3.2);
      expect(bank(hall, 'Panels').mesh.material.color.r).toBe(2.2);
    });

    it('marks strips and panels as lamps, for the picture of the lamps that lights everything else', () => {
      const hall = build();

      expect(bank(hall, 'Strips').mesh.layers.isEnabled(LAMPS)).toBe(true);
      expect(bank(hall, 'Panels').mesh.layers.isEnabled(LAMPS)).toBe(true);
      expect((hall.root.getObjectByName('Hall_Shell') as Mesh).layers.isEnabled(LAMPS)).toBe(false);
    });

    it('gives walls, roof and ribs the grey of the plan, which only the tone mapping makes dark', () => {
      const hall = build();

      for (const name of ['Hall_Shell', 'Hall_Ribs']) {
        const material = (hall.root.getObjectByName(name) as Mesh).material as MeshStandardMaterial;
        expect(material.color.getHexString(), name).toBe('6a6f78');
        expect([material.roughness, material.metalness], name).toEqual([0.75, 0.2]);
      }
    });

    it('makes the triangles above the end walls darker than the walls', () => {
      const hall = build();
      const wall = (hall.root.getObjectByName('Hall_Shell') as Mesh)
        .material as MeshStandardMaterial;

      for (const name of ['Gable_Front', 'Gable_End']) {
        const gable = (hall.root.getObjectByName(name) as Mesh).material as MeshStandardMaterial;
        expect(gable.color.r, name).toBeLessThan(wall.color.r / 4);
      }
    });
  });

  describe('the painted glow', () => {
    it('is hidden until a quality level without bloom asks for it', () => {
      const { glow, root } = build();

      expect(glow?.visible).toBe(false);
      expect(glow?.parent).toBe(root);
      expect(glow?.name).toBe('Strips_Glow');
    });

    it('is drawn from the shape of the strips, so it costs no memory and fades with each strip', () => {
      const hall = build();

      expect(hall.glow?.geometry).toBe(bank(hall, 'Strips').mesh.geometry);
    });

    it('spreads across the hall, whose direction it takes from the camera points', () => {
      const hall = new Group().add(madeUpHall());
      hall.rotation.y = Math.PI / 2;

      const { glow } = build(hall);

      expect(round(glow!.material.uniforms['along'].value.toArray())).toEqual([-1, 0, 0]);
    });
  });

  describe('named points', () => {
    it('finds the bays in the order of their names, each with its side of the hall', () => {
      const file = madeUpHall();
      file.children.reverse();

      expect(
        build(file).bays.map((bay) => `${bay.anchor} ${bay.side} at ${round(bay.at.toArray())}`),
      ).toEqual([
        'Bay_01 1 at 3.5,0,-18',
        'Bay_02 -1 at -3.5,0,-28',
        'Bay_03 1 at 3.5,0,-38',
        'Bay_04 -1 at -3.5,0,-48',
        'Bay_05 1 at 3.5,0,-58',
      ]);
    });

    it('measures a bay in the hall, also when the file has moved it inside another object', () => {
      const file = madeUpHall();
      const moved = new Group();
      moved.position.set(0, 0, -100);
      file.add(moved.add(file.getObjectByName('Bay_05')!));

      expect(round(build(file).bays[4].at.toArray())).toEqual([3.5, 0, -158]);
    });

    it('knows where the camera stands: in the doorway, before the first car and before the last', () => {
      const { camera } = build();

      expect(round(camera.doors.toArray())).toEqual([0, 1.9, 0]);
      expect(round(camera.first.toArray())).toEqual([0, 1.9, -6]);
      expect(round(camera.last.toArray())).toEqual([0, 1.9, -46]);
    });

    it('knows where the camera stands outside: 18 m before the doors, 1.7 m high, looking up 5°', () => {
      const { outside } = build();

      expect(round(outside.at.toArray())).toEqual([0, 1.7, 18]);
      expect(round(lookOf(outside.quaternion))).toEqual([0, 0.087, -0.996]);
      expect(missing).toEqual([]);
    });

    it('takes that place and its direction from the file, also when the file turns the hall', () => {
      const hall = new Group().add(madeUpHall());
      hall.rotation.y = Math.PI / 2;

      const { outside } = build(hall);

      expect(round(outside.at.toArray())).toEqual([18, 1.7, 0]);
      expect(round(lookOf(outside.quaternion))).toEqual([-0.996, 0.087, 0]);
    });

    it('hands out a point by its name, so that a car can be put there', () => {
      const hall = build();

      expect(hall.anchor('Bay_03')?.name).toBe('Bay_03');
      expect(missing).toEqual([]);
    });

    it('reports a point that the file does not have', () => {
      const hall = build();

      expect(hall.anchor('Bay_07')).toBeNull();
      expect(missing).toEqual(['Bay_07']);
    });

    it('covers the floor of the whole hall', () => {
      const { ground } = build();

      expect(round([ground.min.x, ground.max.x, ground.min.z, ground.max.z])).toEqual([
        -8, 8, -68.2, 0,
      ]);
    });
  });

  describe('a file with something missing', () => {
    it('reports a camera point that is missing, and stands where the plan puts it', () => {
      const hall = build(without(madeUpHall(), 'Cam_Hall_End', 'Cam_Doors'));

      expect(missing).toEqual(['Cam_Doors', 'Cam_Hall_End']);
      expect(round(hall.camera.doors.toArray())).toEqual([0, 1.9, 0]);
      expect(round(hall.camera.last.toArray())).toEqual([0, 1.9, -46]);
    });

    it('reports a missing point outside, and stands where the plan puts it', () => {
      const hall = build(without(madeUpHall(), 'Cam_Outside'));

      expect(missing).toEqual(['Cam_Outside']);
      expect(round(hall.outside.at.toArray())).toEqual([0, 1.7, 18]);
      expect(round(lookOf(hall.outside.quaternion))).toEqual([0, 0.087, -0.996]);
    });

    it('reports missing walls, and still shows the rest', () => {
      const hall = build(without(madeUpHall(), 'Hall_Shell'));

      expect(missing).toEqual(['Hall_Shell']);
      expect(meshesIn(hall.root).map((mesh) => mesh.name)).toContain('Strips');
    });

    it('reports a hall without strips, without panels or without bays', () => {
      const file = madeUpHall();
      const gone = file.children
        .filter((thing) => /^(Strip|Softbox|Bay)_/.test(thing.name))
        .map((thing) => thing.name);

      const hall = build(without(file, ...gone));

      expect(missing).toEqual(['Strip_01', 'Softbox_01', 'Bay_01']);
      expect(hall.bays).toEqual([]);
    });
  });

  describe('a hall with baked light', () => {
    const baked = () => build(madeUpBakedHall());
    /** The material of a part as it is drawn once the picture of light has come. */
    const shownAs = (hall: Hall, name: string) =>
      (hall.root.getObjectByName(name) as Mesh).material as MeshBasicMaterial;

    it('misses no part when a part comes as a group of meshes, one for each of its materials', () => {
      const hall = baked();

      expect(hall.root.getObjectByName('Hall_Shell')).toBeInstanceOf(Group);
      expect(missing).toEqual([]);
    });

    it('is known by the picture of light that its file names, with the number its light was divided by', () => {
      expect(baked().baked).toEqual({ picture: 'light.webp', scale: 2.5 });
      expect(build().baked).toBeNull();
      expect(build().ownFloor).toBeNull();
      expect(missing).toEqual([]);
    });

    it('draws all its lamps as one mesh on the lamps layer, instead of the lamps of the file', () => {
      const hall = baked();

      expect(hall.lamps.map((lamps) => `${lamps.mesh.name} ${lamps.count}`)).toEqual(['Lamps 3']);
      expect(bank(hall, 'Lamps').mesh.layers.isEnabled(LAMPS)).toBe(true);
      expect(hall.root.getObjectByName('Light_01')).toBeUndefined();
      expect(
        drawnIn(hall.root)
          .map((mesh) => mesh.name)
          .sort(),
      ).toEqual([
        'Door_01',
        'Floor',
        'Ground',
        'Hall_Ceiling',
        'Hall_Lamps',
        'Hall_Outside',
        'Hall_Shell_1',
        'Hall_Shell_2',
        'Hall_Steelwork',
        'Lamps',
      ]);
    });

    it('gives each lamp the brightness that the file gives it', () => {
      const lamps = bank(baked(), 'Lamps');
      const colours = lamps.mesh.geometry.getAttribute('color') as BufferAttribute;
      // A flat lamp is two triangles: six corners.
      const lampAt = (lamp: number) => colours.getX(lamp * 6);

      expect(lamps.mesh.material.color.r).toBe(2.5);
      expect([0, 1, 2].map(lampAt)).toEqual([1, 0.5, 1]);
    });

    it('keeps the floor of its file, whose light is baked too, and takes its place from it', () => {
      const file = madeUpBakedHall();
      const floor = file.getObjectByName('Floor');

      const hall = build(file);

      expect(hall.ownFloor).toBe(floor);
      expect(hall.root.getObjectByName('Floor')).toBe(floor);
      // The room and the doorway, which reaches 0.6 m out of the hall.
      expect(round([...hall.ground.min.toArray(), ...hall.ground.max.toArray()])).toEqual([
        -8, 0, -68, 8, 0, 0.6,
      ]);
    });

    it('shows each part with baked light in its own colour and photo, times the picture of light', () => {
      const hall = baked();
      const light = new Texture();

      hall.useBakedLight(light);

      for (const name of [
        'Hall_Shell_1',
        'Hall_Shell_2',
        'Hall_Ceiling',
        'Hall_Outside',
        'Ground',
        'Floor',
      ]) {
        const shown = shownAs(hall, name);
        expect(shown, name).toBeInstanceOf(MeshBasicMaterial);
        expect(shown.lightMap, name).toBe(light);
        // bake.py divided the light by 2.5. Three.js divides a picture of light by π.
        expect(shown.lightMapIntensity, name).toBeCloseTo(Math.PI * 2.5, 6);
      }
      expect(shownAs(hall, 'Hall_Shell_1').map?.name).toBe('Bricks');
      expect(shownAs(hall, 'Hall_Shell_2').color.getHexString()).toBe('8a857c');
      expect(shownAs(hall, 'Hall_Ceiling').color.getHexString()).toBe('4b3727');
      expect(shownAs(hall, 'Floor').aoMap?.name).toBe('Joints');
      // Walls and front still share one material.
      expect(shownAs(hall, 'Hall_Outside')).toBe(shownAs(hall, 'Hall_Shell_1'));
    });

    it('reads the picture of light as bake.py writes it', () => {
      const light = new Texture();

      baked().useBakedLight(light);

      // Its first row is at the top, its colours are stored as a screen shows them, and it lies on the second
      // coordinates. Without smaller copies, its pieces do not bleed into each other in the distance.
      expect(light.flipY).toBe(false);
      expect(light.colorSpace).toBe(SRGBColorSpace);
      expect(light.channel).toBe(1);
      expect(light.generateMipmaps).toBe(false);
      expect(light.minFilter).toBe(LinearFilter);
    });

    it('leaves the parts without baked light, steel, shades and glass, to the picture of the hall', () => {
      const file = madeUpBakedHall();
      const parts = ['Hall_Steelwork', 'Hall_Lamps', 'Door_01'];
      const before = parts.map((name) => (file.getObjectByName(name) as Mesh).material);
      const hall = build(file);

      hall.useBakedLight(new Texture());

      parts.forEach((name, index) => expect(materialOf(hall, name), name).toBe(before[index]));
    });

    it('frees the materials that it replaces, but not the photos that the new ones show', () => {
      const file = madeUpBakedHall();
      const freed: string[] = [];
      const brick = (file.getObjectByName('Hall_Shell_1') as Mesh).material as MeshStandardMaterial;
      brick.addEventListener('dispose', () => freed.push('material'));
      brick.map?.addEventListener('dispose', () => freed.push('photo'));

      build(file).useBakedLight(new Texture());

      expect(freed).toEqual(['material']);
    });

    it('has no painted glow', () => {
      expect(baked().glow).toBeNull();
    });

    it('knows where the camera stands outside, as far before the doors as the file says', () => {
      expect(round(baked().outside.at.toArray())).toEqual([0, 1.7, 24]);
    });

    it('reports a missing part, and covers the foot of its walls when the floor is missing', () => {
      const hall = build(without(madeUpBakedHall(), 'Floor', 'Hall_Ceiling', 'Ground'));

      expect(missing).toEqual(['Hall_Ceiling', 'Ground', 'Floor']);
      expect(hall.ownFloor).toBeNull();
      expect(
        round([hall.ground.min.x, hall.ground.max.x, hall.ground.min.z, hall.ground.max.z]),
      ).toEqual([-8, 8, -68, 0]);
    });

    it('gives its memory back: every shape, every material and every picture once, its light included', () => {
      const hall = baked();
      const light = new Texture();
      hall.useBakedLight(light);
      const freed: string[] = [];
      const watched = new Set<object>();
      const watch = (
        thing: { addEventListener: (type: 'dispose', then: () => void) => void },
        name: string,
      ) => {
        if (!watched.has(thing)) {
          watched.add(thing);
          thing.addEventListener('dispose', () => freed.push(name));
        }
      };
      for (const mesh of meshesIn(hall.root)) {
        watch(mesh.geometry, `shape of ${mesh.name}`);
        const material = mesh.material as MeshBasicMaterial;
        watch(material, `material ${material.name}`);
        for (const picture of [material.map, material.aoMap]) {
          if (picture) watch(picture, `picture ${picture.name}`);
        }
      }
      watch(light, 'picture of light');

      hall.dispose();

      expect(freed.sort()).toEqual([
        'material Hall_Brick',
        'material Hall_Ceiling',
        'material Hall_Floor',
        'material Hall_Glass',
        'material Hall_Ground',
        'material Hall_Shade',
        'material Hall_Sill',
        'material Hall_Steel',
        'material Lamps',
        'picture Asphalt',
        'picture Bricks',
        'picture Concrete',
        'picture Joints',
        'picture of light',
        'shape of Door_01',
        'shape of Floor',
        'shape of Ground',
        'shape of Hall_Ceiling',
        'shape of Hall_Lamps',
        'shape of Hall_Outside',
        'shape of Hall_Shell_1',
        'shape of Hall_Shell_2',
        'shape of Hall_Steelwork',
        'shape of Lamps',
      ]);
    });
  });

  it('gives its memory back', () => {
    const hall = build();
    const freed: string[] = [];
    const watched = new Set<object>();
    for (const mesh of meshesIn(hall.root)) {
      // The glow and the strips share their shape. It must be freed once, so it is watched once.
      if (!watched.has(mesh.geometry)) {
        watched.add(mesh.geometry);
        mesh.geometry.addEventListener('dispose', () => freed.push(`shape of ${mesh.name}`));
      }
      (mesh.material as MeshStandardMaterial).addEventListener('dispose', () =>
        freed.push(`material of ${mesh.name}`),
      );
    }

    hall.dispose();

    // Shell and ribs share one material, and so do the two triangles.
    expect(freed.sort()).toEqual([
      'material of Gable_End',
      'material of Gable_Front',
      'material of Hall_Ribs',
      'material of Hall_Shell',
      'material of Panels',
      'material of Strips',
      'material of Strips_Glow',
      'shape of Gable_End',
      'shape of Gable_Front',
      'shape of Hall_Ribs',
      'shape of Hall_Shell',
      'shape of Panels',
      'shape of Strips',
    ]);
  });
});
