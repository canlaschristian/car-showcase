import {
  AddEquation,
  BoxGeometry,
  CustomBlending,
  DoubleSide,
  Group,
  InstancedBufferGeometry,
  LessDepth,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  ShaderLib,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { BayLamp, LampShadows, ShadowDrawing } from './lamp-shadows';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: readonly number[]) =>
  numbers.map((number) => Math.round(number * 1000) / 1000 + 0);

/** Bay 1 of the hall with a car in it: a cube 1 m wide and high, and glass above it if asked. */
const bayWithCar = ({ glass = false, turned = false } = {}) => {
  const bay = new Group();
  bay.position.set(3.5, 0, -18);
  if (turned) {
    bay.rotation.y = Math.PI / 2;
  }
  const car = new Group();
  const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  body.position.y = 0.5;
  car.add(body);
  if (glass) {
    // As the loader makes glass that the file says to blend.
    const pane = new Mesh(
      new BoxGeometry(1, 0.01, 1),
      new MeshStandardMaterial({ transparent: true, opacity: 0.35 }),
    );
    pane.position.y = 1.2;
    car.add(pane);
  }
  bay.add(car);
  bay.updateWorldMatrix(true, true);
  return { bay, car };
};

/** A spotlight 5 m towards the middle of the hall from bay 1, as hall.glb has them, aimed at the car. */
const KEY: BayLamp = {
  at: new Vector3(-1.5, 7, -18),
  axis: new Vector3(5, -6.3, 0).normalize(),
  cone: [Math.cos(MathUtils.degToRad(20)), 0.5],
  power: [3000, 2700, 2400],
  radius: 0.06,
};
/** The pendant over the walk, level with bay 1. */
const PENDANT: BayLamp = {
  at: new Vector3(0, 6.63, -18),
  axis: new Vector3(0, -1, 0),
  cone: null,
  power: [135, 112.5, 78.75],
  radius: 0.225,
};

/** The car as the graphics card draws it for the picture: one shape, drawn once for each point of light. */
const castOf = (drawing: ShadowDrawing) =>
  drawing.scene.children[0] as Mesh<InstancedBufferGeometry, ShaderMaterial>;

/** Paints nothing, and keeps what it was asked to paint, the shape it drew, and what it handed over. */
const painting = () => {
  const drawings: ShadowDrawing[] = [];
  const shapes: Mesh<InstancedBufferGeometry, ShaderMaterial>[] = [];
  const pictures: { texture: Texture; freed: boolean }[] = [];
  const paint = (drawing: ShadowDrawing) => {
    drawings.push(drawing);
    shapes.push(castOf(drawing));
    const picture = { texture: new Texture(), freed: false };
    pictures.push(picture);
    return { texture: picture.texture, dispose: () => (picture.freed = true) };
  };
  return { drawings, shapes, pictures, paint };
};

/** The numbers of one point of light, or of one corner of the car. */
const itemsOf = (shape: Mesh<InstancedBufferGeometry>, name: string) => {
  const attribute = shape.geometry.getAttribute(name);
  return Array.from({ length: attribute.count }, (_, item) =>
    Array.from({ length: attribute.itemSize }, (_, k) => attribute.getComponent(item, k)),
  );
};

/** What Three.js hands the shader of the floor, once the shadows have added their lines to it. */
const floorShader = (shadows: LampShadows) => {
  const material = new MeshBasicMaterial();
  shadows.patch(material);
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
  };
  material.onBeforeCompile(shader as never, {} as never);
  return { material, shader, uniforms: shader.uniforms };
};

describe('LampShadows', () => {
  it('draws the car once into a picture of the floor around it, as far as its shadows fall: 2 cm to a texel', () => {
    const { bay, car } = bayWithCar();
    const { drawings, paint } = painting();
    const shadows = new LampShadows();

    shadows.cast(car, bay, [KEY, PENDANT], paint);

    expect(drawings.length).toBe(1);
    const { minX, maxX, minZ, maxZ } = shadows.area ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    // In the bay's coordinates. The car's own patch of floor, on the side towards the lamps.
    expect(minX).toBeLessThan(-0.5);
    expect(minX).toBeGreaterThan(-0.6);
    // The spotlight stands 5 m before the car and 7 m high: the top of the car's far side falls 1.42 m from the
    // bay, as 0.5 + 5.5 / 6. Its ball adds a centimetre.
    expect(maxX).toBeGreaterThan(1.417 + 0.01);
    expect(maxX).toBeLessThan(1.417 + 0.08);
    // The pendant's disc is 45 cm wide, and its shadow spreads further to the sides.
    expect(maxZ).toBeGreaterThan(0.5 * (6.63 / 5.63) + 0.03);
    expect(maxZ).toBeLessThan(0.5 * (6.63 / 5.63) + 0.12);
    // The points of light spiral, so the two sides differ by a few millimetres.
    expect(minZ).toBeCloseTo(-maxZ, 1);
    expect(drawings[0].width).toBe(Math.ceil((maxX - minX) / 0.02));
    expect(drawings[0].height).toBe(Math.ceil((maxZ - minZ) / 0.02));
  });

  it('lays the car into the coordinates of its bay, and leaves out what lets light through, as glass does', () => {
    const { bay, car } = bayWithCar({ glass: true });
    const { shapes, paint } = painting();

    new LampShadows().cast(car, bay, [KEY, PENDANT], paint);

    const shape = shapes[0];
    const corners = itemsOf(shape, 'position');
    // The cube alone: 24 corners and 12 triangles.
    expect(corners.length).toBe(24);
    expect(shape.geometry.getIndex()?.count).toBe(36);
    expect(round([...new Set(corners.map(([x]) => x))]).sort()).toEqual([-0.5, 0.5]);
    expect(round([...new Set(corners.map(([, y]) => y))]).sort()).toEqual([0, 1]);
  });

  it('casts the car from points across each lamp: as many for each, on a disc as wide as the lamp, across its axis', () => {
    const { bay, car } = bayWithCar();
    const { shapes, paint } = painting();

    new LampShadows().cast(car, bay, [KEY, PENDANT], paint);

    const points = itemsOf(shapes[0], 'lampPoint').map((point) => new Vector3(...point));
    expect(points.length).toBe(32);
    [KEY, PENDANT].forEach((lamp, index) => {
      const centre = bay.worldToLocal(lamp.at.clone());
      const own = points.slice(16 * index, 16 * (index + 1));
      const middle = own.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(16);
      expect(middle.distanceTo(centre), `middle of lamp ${index}`).toBeLessThan(0.01);
      for (const point of own) {
        const off = point.clone().sub(centre);
        expect(off.length()).toBeLessThanOrEqual(lamp.radius);
        expect(Math.abs(off.dot(lamp.axis))).toBeLessThan(1e-6);
      }
      // Spread across the whole disc, not bunched in its middle.
      expect(Math.max(...own.map((point) => point.distanceTo(centre)))).toBeGreaterThan(
        0.9 * lamp.radius,
      );
    });
  });

  it('keeps each lamp in a colour of its own, and draws each point of light in front of the last, so that it counts once where the car hides it', () => {
    const { bay, car } = bayWithCar();
    const { shapes, paint } = painting();

    new LampShadows().cast(car, bay, [KEY, PENDANT], paint);

    const shape = shapes[0];
    const shares = itemsOf(shape, 'lampShare');
    expect(shares.slice(0, 16)).toEqual(Array(16).fill([1 / 16, 0, 0, 0]));
    expect(shares.slice(16)).toEqual(Array(16).fill([0, 1 / 16, 0, 0]));
    const depths = itemsOf(shape, 'sampleDepth').map(([depth]) => depth);
    depths.slice(1).forEach((depth, index) => expect(depth).toBeLessThan(depths[index]));
    expect(Math.max(...depths)).toBeLessThan(1);
    expect(Math.min(...depths)).toBeGreaterThan(-1);
    expect(shape.geometry.instanceCount).toBe(32);
    // Each point adds its share where it is hidden, once: a second triangle of the car on the same texel lies at
    // the same depth, and the depth test turns it away.
    const { material } = shape;
    expect([
      material.blending,
      material.blendEquation,
      material.blendSrc,
      material.blendDst,
    ]).toEqual([CustomBlending, AddEquation, OneFactor, OneFactor]);
    expect([material.depthTest, material.depthWrite, material.depthFunc]).toEqual([
      true,
      true,
      LessDepth,
    ]);
    // Cast onto the floor, a triangle may turn its back to the camera.
    expect(material.side).toBe(DoubleSide);
    expect(shape.frustumCulled).toBe(false);
  });

  it('frees the shape that it drew once the picture is made, and keeps the picture', () => {
    const { bay, car } = bayWithCar();
    const { drawings, pictures, paint } = painting();
    const freed: string[] = [];
    const shadows = new LampShadows();
    const free = (what: string) => () => freed.push(what);

    shadows.cast(car, bay, [KEY], (drawing) => {
      const { geometry, material } = castOf(drawing);
      geometry.addEventListener('dispose', free('shape'));
      material.addEventListener('dispose', free('material'));
      return paint(drawing);
    });

    expect(freed.sort()).toEqual(['material', 'shape']);
    expect(drawings[0].scene.children).toEqual([]);
    expect(pictures[0].freed).toBe(false);
    // The car keeps its own shapes.
    expect((car.children[0] as Mesh).geometry.getAttribute('position').count).toBe(24);
  });

  it('lets the floor take away the light that the car hides from each lamp, as bake.py lit the floor with it', () => {
    const { bay, car } = bayWithCar();
    const { pictures, paint } = painting();
    const shadows = new LampShadows();
    const { material, shader, uniforms } = floorShader(shadows);

    shadows.cast(car, bay, [KEY, PENDANT], paint);

    const { minX, maxX, minZ, maxZ } = shadows.area ?? { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
    expect(uniforms['lampShadows'].value).toBe(pictures[0].texture);
    expect(round((uniforms['lampShadowsArea'].value as Vector4).toArray())).toEqual(
      round([minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ)]),
    );
    // In the bay's coordinates, with no third lamp.
    const vectors = (name: string) =>
      (uniforms[name].value as (Vector3 | Vector2)[]).map((value) => round(value.toArray()));
    expect(vectors('shadowLampAt')).toEqual([
      [-5, 7, 0],
      [-3.5, 6.63, 0],
      [0, 0, 0],
    ]);
    expect(vectors('shadowLampAxis')).toEqual([round(KEY.axis.toArray()), [0, -1, 0], [0, 0, 0]]);
    // A diffuser has no cone.
    expect(vectors('shadowLampCone')).toEqual([
      [0.94, 0.5],
      [0, 0],
      [0, 0],
    ]);
    expect(vectors('shadowLampPower')).toEqual([
      [3000, 2700, 2400],
      [135, 112.5, 78.75],
      [0, 0, 0],
    ]);
    // From the hall into the bay.
    const from = uniforms['lampShadowsFrom'].value as Matrix4;
    expect(round(new Vector3(3.5, 0, -18).applyMatrix4(from).toArray())).toEqual([0, 0, 0]);
    expect(material.customProgramCacheKey()).toBe('lamp-shadows');
    expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse - hiddenLight(');
    expect(shader.vertexShader).toContain('vLampShadowsAt = ( lampShadowsFrom * modelMatrix');
  });

  it('works in the coordinates of a bay that is turned', () => {
    const { bay, car } = bayWithCar({ turned: true });
    const { paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);

    shadows.cast(car, bay, [KEY], paint);

    // Turned by 90°, the bay's +Z looks along the hall's +X, where the lamp is not: it stands at the bay's -Z.
    const at = (uniforms['shadowLampAt'].value as Vector3[])[0];
    expect(round(at.toArray())).toEqual([0, 7, -5]);
    const from = uniforms['lampShadowsFrom'].value as Matrix4;
    expect(round(new Vector3(3.5, 0, -17).applyMatrix4(from).toArray())).toEqual([-1, 0, 0]);
  });

  it('takes the shadows of a new car in place of the last, and frees the last picture', () => {
    const first = bayWithCar();
    const second = bayWithCar();
    const { pictures, paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);

    shadows.cast(first.car, first.bay, [KEY], paint);
    shadows.cast(second.car, second.bay, [KEY, PENDANT], paint);

    expect(pictures.map(({ freed }) => freed)).toEqual([true, false]);
    expect(uniforms['lampShadows'].value).toBe(pictures[1].texture);
  });

  it('casts nothing without lamps or without a car that hides them, and the floor then takes nothing away', () => {
    const { bay, car } = bayWithCar();
    const glass = bayWithCar({ glass: true });
    glass.car.remove(glass.car.children[0]);
    const { drawings, pictures, paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);
    shadows.cast(car, bay, [KEY], paint);

    shadows.cast(car, bay, [], paint);
    shadows.cast(glass.car, glass.bay, [KEY], paint);

    expect(drawings.length).toBe(1);
    expect(pictures[0].freed).toBe(true);
    expect(shadows.area).toBeNull();
    expect(uniforms['lampShadows'].value).toBeNull();
    for (const power of uniforms['shadowLampPower'].value as Vector3[]) {
      expect(power.toArray()).toEqual([0, 0, 0]);
    }
  });

  it('takes the first three lamps of a bay, one for each colour of its picture', () => {
    const { bay, car } = bayWithCar();
    const { shapes, paint } = painting();

    new LampShadows().cast(car, bay, [KEY, PENDANT, KEY, PENDANT], paint);

    const shares = itemsOf(shapes[0], 'lampShare');
    expect(shares.length).toBe(48);
    expect(shares[47]).toEqual([0, 0, 1 / 16, 0]);
  });

  it('frees its picture when it is disposed', () => {
    const { bay, car } = bayWithCar();
    const { pictures, paint } = painting();
    const shadows = new LampShadows();
    shadows.cast(car, bay, [KEY], paint);

    shadows.dispose();

    expect(pictures[0].freed).toBe(true);
    expect(shadows.area).toBeNull();
  });
});
