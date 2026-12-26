import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  ShaderLib,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three';
import { Hall } from './hall';
import { LampShadows } from './lamp-shadows';
import { madeUpHall, withBayLamps, withSky, withSpotlights, without } from './made-up-hall.testing';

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
/** The material of a part of a hall, as the file has it. */
const materialOf = (hall: Hall, name: string) =>
  (hall.root.getObjectByName(name) as Mesh).material as MeshStandardMaterial;
/** The material of a part as it is drawn once the picture of light has come. */
const shownAs = (hall: Hall, name: string) =>
  (hall.root.getObjectByName(name) as Mesh).material as MeshBasicMaterial;
/** What three.js hands the shader of a part's material, once that material has added its lines to it. */
const uniformsOf = (hall: Hall, name: string) => {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
  };
  shownAs(hall, name).onBeforeCompile(shader as never, {} as never);
  return shader.uniforms;
};

/** What three.js hands the shader of a part's own material, one that mirrors, once it has added its lines. */
const mirrorUniformsOf = (hall: Hall, name: string) => {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
  };
  materialOf(hall, name).onBeforeCompile(shader as never, {} as never);
  return shader.uniforms;
};
const pointOf = (uniforms: Record<string, { value: unknown }>, name: string) =>
  round((uniforms[name].value as Vector3).toArray());

describe('Hall', () => {
  let missing: string[];
  const build = (file: Group = madeUpHall()) => new Hall(file, (name) => missing.push(name));

  beforeEach(() => (missing = []));

  describe('what is drawn', () => {
    it('misses no part when a part comes as a group of meshes, one for each of its materials', () => {
      const hall = build();

      expect(hall.root.getObjectByName('Hall_Shell')).toBeInstanceOf(Group);
      expect(missing).toEqual([]);
    });

    it('draws all its lamps as one mesh, instead of the lamps of the file', () => {
      const hall = build();

      expect(`${hall.lamps.mesh.name} ${hall.lamps.count}`).toBe('Lamps 3');
      expect(hall.root.getObjectByName('Light_01')).toBeUndefined();
      expect(
        drawnIn(hall.root)
          .map((mesh) => mesh.name)
          .sort(),
      ).toEqual([
        'Door_01',
        'Door_02',
        'Door_03',
        'Door_04',
        'Floor',
        'Ground',
        'Ground_Far',
        'Hall_Ceiling',
        'Hall_Lamps',
        'Hall_Outside',
        'Hall_Shell_1',
        'Hall_Shell_2',
        'Hall_Steelwork',
        'Lamps',
        'Neighbours',
      ]);
    });

    it('gives each lamp the brightness that the file gives it', () => {
      const { lamps } = build();
      const colours = lamps.mesh.geometry.getAttribute('color') as BufferAttribute;
      // A flat lamp is two triangles: six corners.
      const lampAt = (lamp: number) => colours.getX(lamp * 6);

      expect(lamps.mesh.material.color.r).toBe(2.5);
      expect([0, 1, 2].map(lampAt)).toEqual([1, 0.5, 1]);
    });

    it('gives each lamp the colour of its light that the file gives it, or white', () => {
      const file = madeUpHall();
      // As hall.py writes it: a lamp of 3000 K, as bright as white light. The third lamp has none.
      (file.getObjectByName('Light_01') as Mesh).userData['colour'] = [1.17, 0.98, 0.7];
      (file.getObjectByName('Light_02') as Mesh).userData['colour'] = [1, 1, 1];
      (file.getObjectByName('Light_03') as Mesh).userData['colour'] = 'warm';
      const colours = build(file).lamps.mesh.geometry.getAttribute('color') as BufferAttribute;
      const lampAt = (lamp: number) =>
        [colours.getX(lamp * 6), colours.getY(lamp * 6), colours.getZ(lamp * 6)].map(
          (value) => Math.round(value * 1000) / 1000,
        );

      expect([0, 1, 2].map(lampAt)).toEqual([
        [1.17, 0.98, 0.7],
        [0.5, 0.5, 0.5],
        [1, 1, 1],
      ]);
    });

    it('dims the light around the steel in its channels, as the file says, and keeps any other steel as it is', () => {
      const file = madeUpHall();
      const steel = (file.getObjectByName('Hall_Steelwork') as Mesh)
        .material as MeshStandardMaterial;
      // A door's frame of the same steel, for which the file gives no shares.
      const frame = new Mesh(new BoxGeometry(0.1, 4, 0.1), steel);
      frame.name = 'Hall_Frames';
      file.add(frame);

      const hall = build(file);
      const shaded = (hall.root.getObjectByName('Hall_Steelwork') as Mesh)
        .material as MeshStandardMaterial;

      expect([shaded === steel, shaded.name, shaded.customProgramCacheKey()]).toEqual([
        false,
        'Hall_Steel',
        'occlusion',
      ]);
      expect(frame.material).toBe(steel);
    });

    it('smooths the edges of the leaves of its trees, with the samples that the picture has at each pixel', () => {
      const file = madeUpHall();
      // As the loader makes the trees of the file: a picture whose clear parts are cut away.
      const leaves = new MeshBasicMaterial({ name: 'Hall_Trees', alphaTest: 0.5 });
      const trees = new Mesh(new BoxGeometry(4, 6, 4), leaves);
      trees.name = 'Trees';
      file.add(trees);

      build(file);

      expect(leaves.alphaToCoverage).toBe(true);
    });

    it('frees the steel that no part shows any more, once each part has its dimmed copy', () => {
      const file = madeUpHall();
      const steel = (file.getObjectByName('Hall_Steelwork') as Mesh)
        .material as MeshStandardMaterial;
      const freed: string[] = [];
      steel.addEventListener('dispose', () => freed.push(steel.name));

      build(file);

      expect(freed).toEqual(['Hall_Steel']);
    });

    it('stands in for the spotlights of a bay with discs 45 cm wide, each as strong as its spotlight', () => {
      const hall = build(withSpotlights(madeUpHall()));

      const { discs, keys } = hall.keyDiscs('Bay_01') ?? { discs: null, keys: [] };
      const corners = discs?.cornersOf(0) ?? [];
      const middle = corners
        .reduce((sum: Vector3, corner: Vector3) => sum.add(corner), new Vector3())
        .divideScalar(corners.length);
      const widest = Math.max(...corners.map((corner: Vector3) => corner.distanceTo(middle))) * 2;
      const material = discs?.mesh.material;
      const colours = discs?.mesh.geometry.getAttribute('color');

      expect(keys).toEqual([0, 1]);
      // Where the lens is, as wide as the brief says.
      expect([round(middle.toArray()), round([widest])[0]]).toEqual([[3.5, 6.65, -18], 0.45]);
      // The lens of 0.5 × 0.5 m and brightness 2.5 sends 0.625 per steradian. A disc of 24 sides and 45 cm has
      // 0.1572 m², so it is 3.975 bright, in the colour of the lens. The second lamp is half as bright.
      expect(
        round([
          (material?.color.r ?? 0) * (colours?.getX(0) ?? 0),
          (material?.color.g ?? 0) * (colours?.getY(0) ?? 0),
          (material?.color.r ?? 0) * (colours?.getX(corners.length) ?? 0),
        ]),
      ).toEqual([3.975, 3.578, 1.988]);
      // It faces where its lens faces, with its beam.
      expect(round(discs?.beamOf(0).axis.toArray() ?? [])).toEqual([0, -1, 0]);
      expect(round([...(discs?.beamOf(0).cone ?? [])])).toEqual([0.94, 0.5]);
    });

    it('has no discs for a bay without spotlights', () => {
      expect(build(withSpotlights(madeUpHall())).keyDiscs('Bay_02')).toBeNull();
    });

    it("names the lamps whose shadows a bay's car casts: its spotlights, each where Blender lit it, and its pendant", () => {
      const lamps = build(withBayLamps(madeUpHall())).bayLamps('Bay_01');

      expect(
        lamps.map(({ at, axis, cone, power, radius }) => ({
          at: round(at.toArray()),
          axis: round(axis.toArray()),
          cone: cone && round([...cone]),
          power: round([...power]),
          radius,
        })),
      ).toEqual([
        // Blender's spotlight is a ball as wide as the lens, just before it.
        {
          at: [3.5, 6.59, -18],
          axis: [0, -1, 0],
          cone: [0.94, 0.5],
          power: [3000, 2700, 2400],
          radius: 0.06,
        },
        {
          at: [3.5, 6.59, -28],
          axis: [0, -1, 0],
          cone: [0.94, 0.5],
          power: [3000, 2700, 2400],
          radius: 0.06,
        },
        // The pendant's disc shines from where it glows, most of all straight down.
        {
          at: [0, 6.63, -18],
          axis: [0, -1, 0],
          cone: null,
          power: [135, 112.5, 78.75],
          radius: 0.225,
        },
      ]);
    });

    it('names no lamps for a bay that has none, nor lamps that the file gives no watts', () => {
      const file = withBayLamps(madeUpHall());
      delete (file.getObjectByName('Light_02') as Mesh).userData['watts'];
      const hall = build(file);

      expect(hall.bayLamps('Bay_02')).toEqual([]);
      expect(hall.bayLamps('Bay_01').map(({ at }) => round(at.toArray()))).toEqual([
        [3.5, 6.59, -18],
        [0, 6.63, -18],
      ]);
    });

    it('gives each lamp the beam that the file gives it, where the hall is', () => {
      const file = madeUpHall();
      // As hall.py writes them, in the coordinates of the website: a lens that shines down in a cone of 40°, a
      // diffuser that faces the end of the hall, and a lamp that says nothing. The whole hall is turned.
      Object.assign((file.getObjectByName('Light_01') as Mesh).userData, {
        axis: [0, -1, 0],
        shape: 'lens',
        cone_deg: 40,
        blend: 0.5,
      });
      Object.assign((file.getObjectByName('Light_02') as Mesh).userData, {
        axis: [0, 0, -1],
        shape: 'diffuser',
      });
      file.rotation.y = Math.PI / 2;
      const geometry = build(file).lamps.mesh.geometry;
      const at = (name: string, lamp: number) => {
        const attribute = geometry.getAttribute(name) as BufferAttribute;
        return Array.from(
          { length: attribute.itemSize },
          (_, index) => Math.round(attribute.getComponent(lamp * 6, index) * 1000) / 1000 + 0,
        );
      };

      expect([0, 1, 2].map((lamp) => at('lampAxis', lamp))).toEqual([
        [0, -1, 0],
        // Turned by 90°, the end of the hall lies towards -X.
        [-1, 0, 0],
        [0, 0, 0],
      ]);
      expect([0, 1, 2].map((lamp) => at('lampCone', lamp))).toEqual([
        [0.94, 0.5],
        [0, 0],
        [0, 0],
      ]);
    });

    it('keeps the floor of its file, whose light is baked too, and takes its place from it', () => {
      const file = madeUpHall();
      const floor = file.getObjectByName('Floor');

      const hall = build(file);

      expect(hall.root.getObjectByName('Floor')).toBe(floor);
      // The room and the doorway, which reaches 0.6 m out of the hall.
      expect(round([...hall.ground.min.toArray(), ...hall.ground.max.toArray()])).toEqual([
        -8, 0, -68, 8, 0, 0.6,
      ]);
    });

    it('has a painted glow around its lamps, hidden until a level asks for it', () => {
      const hall = build();

      expect(hall.glow.name).toBe('Lamps_Glow');
      expect(hall.glow.parent).toBe(hall.root);
      expect(hall.glow.visible).toBe(false);
    });
  });

  describe('its baked light', () => {
    it('is known by the picture of light that its file names, with the number its light was divided by', () => {
      expect(build().baked).toEqual({ picture: 'light.webp', scale: 2.5 });
      expect(missing).toEqual([]);
    });

    it('is reported missing when the file names no picture, and the parts keep the materials of the file', () => {
      const file = madeUpHall();
      delete file.userData['light_map'];
      const hall = build(file);

      hall.useBakedLight(new Texture());

      expect(hall.baked).toBeNull();
      expect(missing).toEqual(['light_map']);
      expect(materialOf(hall, 'Hall_Shell_1')).toBeInstanceOf(MeshStandardMaterial);
      expect(hall.bakedParts).toEqual([]);
    });

    it('shows each part with baked light in its own colour and photo, times the picture of light', () => {
      const hall = build();
      const light = new Texture();

      hall.useBakedLight(light);

      for (const [name, scale] of [
        ['Hall_Shell_1', 2.5],
        ['Hall_Shell_2', 2.5],
        ['Floor', 2.5],
        ['Hall_Ceiling', 0.5],
        ['Hall_Outside', 0.4],
        ['Ground', 0.4],
        ['Neighbours', 0.4],
        ['Ground_Far', 0.05],
      ] as const) {
        const shown = shownAs(hall, name);
        expect(shown, name).toBeInstanceOf(MeshBasicMaterial);
        expect(shown.lightMap, name).toBe(light);
        // bake.py divided the light of each group of parts by its own number, so that the dark street keeps as
        // many shades as the bright hall. Three.js divides a picture of light by π.
        expect(shown.lightMapIntensity, name).toBeCloseTo(Math.PI * scale, 6);
      }
      expect(shownAs(hall, 'Hall_Shell_1').map?.name).toBe('Bricks');
      expect(shownAs(hall, 'Hall_Shell_2').color.getHexString()).toBe('8a857c');
      expect(shownAs(hall, 'Hall_Ceiling').color.getHexString()).toBe('4b3727');
      expect(shownAs(hall, 'Floor').aoMap?.name).toBe('Joints');
      // Walls and front still share their photo, and each has the number of its light.
      expect(shownAs(hall, 'Hall_Outside').map).toBe(shownAs(hall, 'Hall_Shell_1').map);
    });

    it('shares one material between parts of one material whose light has one number', () => {
      const file = madeUpHall();
      (file.getObjectByName('Hall_Outside') as Mesh).userData['light_scale'] = 2.5;
      const hall = build(file);

      hall.useBakedLight(new Texture());

      expect(shownAs(hall, 'Hall_Outside')).toBe(shownAs(hall, 'Hall_Shell_1'));
    });

    // It can come after "Try again", when the cars stand in their bays already.
    it('gives the light to the parts of the hall alone, and to no car that stands in it', () => {
      const hall = build();
      const paint = new MeshStandardMaterial();
      const car = new Mesh(new BoxGeometry(), paint);
      car.geometry.setAttribute('uv1', car.geometry.getAttribute('uv'));
      hall.root.getObjectByName('Bay_01')!.add(car);

      hall.useBakedLight(new Texture());

      expect(car.material).toBe(paint);
      expect(hall.bakedParts).not.toContain(car);
    });

    it('takes the number of the file for a part that names none, or none that it can use', () => {
      const file = madeUpHall();
      delete (file.getObjectByName('Hall_Ceiling') as Mesh).userData['light_scale'];
      (file.getObjectByName('Ground') as Mesh).userData['light_scale'] = -1;
      const hall = build(file);

      hall.useBakedLight(new Texture());

      expect(shownAs(hall, 'Hall_Ceiling').lightMapIntensity).toBeCloseTo(Math.PI * 2.5, 6);
      expect(shownAs(hall, 'Ground').lightMapIntensity).toBeCloseTo(Math.PI * 2.5, 6);
    });

    it('reads the picture of light as bake.py writes it', () => {
      const light = new Texture();

      build().useBakedLight(light);

      // Its first row is at the top, its colours are stored as a screen shows them, and it lies on the second
      // coordinates. Without smaller copies, its pieces do not bleed into each other in the distance.
      expect(light.flipY).toBe(false);
      expect(light.colorSpace).toBe(SRGBColorSpace);
      expect(light.channel).toBe(1);
      expect(light.generateMipmaps).toBe(false);
      expect(light.minFilter).toBe(LinearFilter);
    });

    it('leaves the parts without baked light, steel, shades and glass, to the picture of the hall', () => {
      const parts = ['Hall_Steelwork', 'Hall_Lamps', 'Door_01'];
      const hall = build();
      // As the hall made them: the steel has its copy with the light around dimmed in its channels.
      const before = parts.map((name) => materialOf(hall, name));

      hall.useBakedLight(new Texture());

      parts.forEach((name, index) => expect(materialOf(hall, name), name).toBe(before[index]));
    });

    it('frees the materials that it replaces, but not the photos that the new ones show', () => {
      const file = madeUpHall();
      const freed: string[] = [];
      const brick = (file.getObjectByName('Hall_Shell_1') as Mesh).material as MeshStandardMaterial;
      brick.addEventListener('dispose', () => freed.push('material'));
      brick.map?.addEventListener('dispose', () => freed.push('photo'));

      build(file).useBakedLight(new Texture());

      expect(freed).toEqual(['material']);
    });
  });

  describe("the light walls' light", () => {
    const lit = () => {
      const hall = build();
      hall.useBakedLight(new Texture());
      hall.useWallsLight(new Texture());
      return hall;
    };
    const tints = (hall: Hall) =>
      (uniformsOf(hall, 'Floor')['wallTints'].value as Vector3[]).map((tint) =>
        round(tint.toArray()),
      );

    it('is known by the picture that its file names, with the number its light was divided by', () => {
      expect(build().wallsLight).toEqual({ picture: 'walls.webp', scale: 0.4 });
      expect(missing).toEqual([]);
    });

    it('is reported missing when the file names no picture', () => {
      const file = madeUpHall();
      delete file.userData['walls_map'];

      expect(build(file).wallsLight).toBeNull();
      expect(missing).toEqual(['walls_map']);
    });

    it("lets the floor take the shadows of a car under its bay's lamps, and nothing else", () => {
      const hall = lit();

      hall.useLampShadows(new LampShadows());

      expect(shownAs(hall, 'Floor').customProgramCacheKey()).toBe('walls-light+lamp-shadows');
      for (const name of ['Hall_Shell_1', 'Hall_Ceiling', 'Ground']) {
        expect(shownAs(hall, name).customProgramCacheKey(), name).not.toContain('lamp-shadows');
      }
    });

    it('lights the floor, the brick and the boards of the inside, and nothing outside', () => {
      const hall = lit();
      const patched = (name: string) =>
        shownAs(hall, name).customProgramCacheKey() === 'walls-light';

      for (const name of ['Floor', 'Hall_Shell_1', 'Hall_Shell_2', 'Hall_Ceiling']) {
        expect(patched(name), name).toBe(true);
      }
      for (const name of ['Hall_Outside', 'Ground', 'Neighbours', 'Ground_Far']) {
        expect(patched(name), name).toBe(false);
      }
    });

    it('lights the surfaces around a wall in its colour, where the file says its light lies', () => {
      const hall = lit();

      hall.lightWall('Wall_Bay_01', new Color(1, 0, 0), 0.5);
      hall.lightWall('Wall_Bay_03', new Color(0, 0, 1), 1);

      // Wall 1 is the nearer of the first layer's two walls, and wall 3 has the third layer alone.
      expect(tints(hall)).toEqual([
        [0.5, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 1],
        [0, 0, 1],
      ]);
      // Halfway between walls 1 and 4, 18 and 48 m into the hall.
      expect(uniformsOf(hall, 'Floor')['wallSplits'].value).toEqual([33, 43, 38]);
      expect(uniformsOf(hall, 'Hall_Ceiling')['wallsScale'].value).toBe(0.4);
    });

    it('reports a light wall whose point names no layer, and lights the others', () => {
      const file = madeUpHall();
      delete file.getObjectByName('Wall_Bay_03')?.userData['walls_layer'];
      const hall = build(file);
      hall.useBakedLight(new Texture());

      hall.useWallsLight(new Texture());
      hall.lightWall('Wall_Bay_03', new Color(1, 1, 1), 1);
      hall.lightWall('Wall_Bay_02', new Color(1, 1, 1), 1);

      expect(missing).toEqual(['walls_layer of Wall_Bay_03']);
      expect(tints(hall)).toEqual([
        [0, 0, 0],
        [0, 0, 0],
        [1, 1, 1],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ]);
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

    it('knows where the camera stands outside, as the file says: 24 m before the doors, looking up 6°', () => {
      const { outside } = build();

      expect(round(outside.at.toArray())).toEqual([0, 1.7, 24]);
      expect(round(lookOf(outside.quaternion))).toEqual([0, 0.105, -0.995]);
      expect(missing).toEqual([]);
    });

    it('takes that place and its direction from the file, also when the file turns the hall', () => {
      const file = madeUpHall();
      const turned = new Group().add(file);
      turned.userData = file.userData;
      turned.rotation.y = Math.PI / 2;

      const { outside } = build(turned);

      expect(round(outside.at.toArray())).toEqual([24, 1.7, 0]);
      expect(round(lookOf(outside.quaternion))).toEqual([-0.995, 0.105, 0]);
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
  });

  describe('what the steel, shades and glass mirror', () => {
    it('the hall from Probe_Hall and the street from Probe_Outside, each fitted to the box that the file gives it', () => {
      const hall = build();
      const [inside, outside] = [new Texture(), new Texture()];

      hall.reflect(inside, outside);

      // The steel keeps its occlusion, and the glass mirrors as glass does.
      for (const [name, program] of [
        ['Hall_Steelwork', 'occlusion+probes'],
        ['Hall_Lamps', 'probes'],
        ['Door_01', 'glass+probes'],
      ]) {
        expect(materialOf(hall, name).envMap, name).toBe(inside);
        expect(materialOf(hall, name).customProgramCacheKey(), name).toBe(program);
      }
      const uniforms = mirrorUniformsOf(hall, 'Hall_Lamps');
      expect(uniforms['probeStreet'].value).toBe(outside);
      expect(uniforms['probeStreetShown'].value).toBe(true);
      expect(
        [
          'probeHallAt',
          'probeHallLow',
          'probeHallHigh',
          'probeStreetAt',
          'probeStreetLow',
          'probeStreetHigh',
        ].map((name) => pointOf(uniforms, name)),
      ).toEqual([
        [0, 2, -34],
        [-8, 0, -68],
        [8, 9, 0],
        [0, 2.5, 6],
        [-11, 0, 0.6],
        [11, 12, 17],
      ]);
      expect(missing).toEqual([]);
    });

    it('has the pictures made where those points stand in the world, also when the file turns the hall', () => {
      const file = madeUpHall();
      const turned = new Group().add(file);
      turned.userData = file.userData;
      turned.rotation.y = Math.PI / 2;
      const hall = build(turned);

      expect(round(hall.probePoints.hall!.toArray())).toEqual([-34, 2, 0]);
      expect(round(hall.probePoints.street!.toArray())).toEqual([6, 2.5, 0]);
      hall.reflect(new Texture(), new Texture());
      const fromWorld = mirrorUniformsOf(hall, 'Hall_Lamps')['probeFromWorld'].value as Matrix4;
      expect(round(new Vector3(-34, 2, 0).applyMatrix4(fromWorld).toArray())).toEqual([0, 2, -34]);
    });

    it('mirrors a new picture of the hall at once, with the program that it has', () => {
      const hall = build();
      const street = new Texture();
      hall.reflect(new Texture(), street);
      const version = materialOf(hall, 'Hall_Lamps').version;
      const again = new Texture();

      hall.reflect(again, street);

      expect(materialOf(hall, 'Hall_Lamps').envMap).toBe(again);
      expect(materialOf(hall, 'Hall_Lamps').version).toBe(version);
    });

    it('lets glass mirror more where it is seen at a glancing angle, and nothing else', () => {
      const hall = build();

      expect(materialOf(hall, 'Door_01').customProgramCacheKey()).toBe('glass');
      expect(materialOf(hall, 'Hall_Lamps').customProgramCacheKey()).not.toMatch(/glass/);
      expect(materialOf(hall, 'Hall_Steelwork').customProgramCacheKey()).toBe('occlusion');
    });

    it('shows the sky and the trees, which glow by themselves, in its pictures of light', () => {
      expect(build(withSky(madeUpHall())).skyParts.map((part) => part.name)).toEqual([
        'Sky',
        'Trees',
      ]);
      expect(build().skyParts).toEqual([]);
    });

    it('reports a file without those points, and lets everything mirror one picture of the hall as before', () => {
      const hall = build(without(madeUpHall(), 'Probe_Hall', 'Probe_Outside'));
      const inside = new Texture();

      hall.reflect(inside, null);

      expect(missing).toEqual(['Probe_Hall', 'Probe_Outside']);
      expect(hall.probePoints).toEqual({ hall: null, street: null });
      expect(materialOf(hall, 'Hall_Lamps').envMap).toBe(inside);
      expect(materialOf(hall, 'Hall_Lamps').customProgramCacheKey()).not.toMatch(/probes/);
    });

    it("reports a point without a box, and lets everything mirror the hall when it is the street's", () => {
      const file = madeUpHall();
      delete file.getObjectByName('Probe_Outside')!.userData['box_max'];
      const hall = build(file);

      hall.reflect(new Texture(), new Texture());

      expect(missing).toEqual(['box of Probe_Outside']);
      expect(hall.probePoints.street).toBeNull();
      expect(round(hall.probePoints.hall!.toArray())).toEqual([0, 2, -34]);
      expect(mirrorUniformsOf(hall, 'Hall_Lamps')['probeStreetShown'].value).toBe(false);
    });
  });

  describe('a file with something missing', () => {
    it('reports a camera point that is missing, and stands at its usual place', () => {
      const hall = build(without(madeUpHall(), 'Cam_Hall_End', 'Cam_Doors'));

      expect(missing).toEqual(['Cam_Doors', 'Cam_Hall_End']);
      expect(round(hall.camera.doors.toArray())).toEqual([0, 1.9, 0]);
      expect(round(hall.camera.last.toArray())).toEqual([0, 1.9, -46]);
    });

    it('reports a missing leaf of the gate, and opens with the others', () => {
      const { gate } = build(without(madeUpHall(), 'Door_03'));

      gate.open = 1;

      expect(missing).toEqual(['Door_03']);
      expect(gate.box.min.x).toBeCloseTo(-4, 5);
      expect(gate.box.max.x).toBeCloseTo(4, 5);
    });

    it('reports a missing point outside, and stands at its usual place', () => {
      const hall = build(without(madeUpHall(), 'Cam_Outside'));

      expect(missing).toEqual(['Cam_Outside']);
      expect(round(hall.outside.at.toArray())).toEqual([0, 1.7, 18]);
      expect(round(lookOf(hall.outside.quaternion))).toEqual([0, 0.087, -0.996]);
    });

    it('reports missing parts, and covers the foot of its walls when the floor is missing', () => {
      const hall = build(without(madeUpHall(), 'Floor', 'Hall_Ceiling', 'Ground'));

      expect(missing).toEqual(['Hall_Ceiling', 'Ground', 'Floor']);
      expect(
        round([hall.ground.min.x, hall.ground.max.x, hall.ground.min.z, hall.ground.max.z]),
      ).toEqual([-8, 8, -68, 0]);
    });

    it('reports a hall without lamps or without bays, and still shows the rest', () => {
      const file = madeUpHall();
      const gone = file.children
        .filter((thing) => /^(Light|Bay)_/.test(thing.name))
        .map((thing) => thing.name);

      const hall = build(without(file, ...gone));

      expect(missing).toEqual(['Light_01', 'Bay_01']);
      expect(hall.bays).toEqual([]);
      expect(meshesIn(hall.root).map((mesh) => mesh.name)).toContain('Hall_Shell_1');
    });
  });

  it('gives its memory back: every shape, every material and every picture once, its light included', () => {
    const hall = build();
    const light = new Texture();
    const walls = new Texture();
    hall.useBakedLight(light);
    hall.useWallsLight(walls);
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
    watch(walls, "picture of the walls' light");

    hall.dispose();

    expect(freed.sort()).toEqual([
      // One for the walls and one for the front, whose light has another number.
      'material Hall_Brick',
      'material Hall_Brick',
      'material Hall_Ceiling',
      'material Hall_Floor',
      'material Hall_Glass',
      'material Hall_Ground',
      'material Hall_Ground_Far',
      'material Hall_Neighbours',
      'material Hall_Shade',
      'material Hall_Sill',
      'material Hall_Steel',
      'material Lamps',
      'material Lamps_Glow',
      'picture Asphalt',
      'picture Bricks',
      'picture Concrete',
      'picture Joints',
      'picture of light',
      "picture of the walls' light",
      'shape of Door_01',
      'shape of Door_02',
      'shape of Door_03',
      'shape of Door_04',
      'shape of Floor',
      'shape of Ground',
      'shape of Ground_Far',
      'shape of Hall_Ceiling',
      'shape of Hall_Lamps',
      'shape of Hall_Outside',
      'shape of Hall_Shell_1',
      'shape of Hall_Shell_2',
      'shape of Hall_Steelwork',
      'shape of Lamps',
      'shape of Lamps_Glow',
      'shape of Neighbours',
    ]);
  });
});
