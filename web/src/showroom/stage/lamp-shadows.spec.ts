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

/** Bay 1 of the hall, or the bay at another point, with a car in it: a cube 1 m wide and high, and glass above it if asked. */
const bayWithCar = ({ glass = false, turned = false, at = [3.5, 0, -18] } = {}) => {
  const bay = new Group();
  bay.position.fromArray(at);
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
/** Bay 2 stands across the walk, 10 m deeper: a spotlight 5 m towards the middle of the hall from it. */
const BAY_2 = [-3.5, 0, -28];
const KEY_2: BayLamp = {
  ...KEY,
  at: new Vector3(1.5, 7, -28),
  axis: new Vector3(-5, -6.3, 0).normalize(),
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

/**
 * What the floor's shader holds in one of its places for a bay: the bay's picture, its patch of floor, the way from
 * the hall into the bay, and its three lamps.
 */
const placeIn = (uniforms: Record<string, { value: unknown }>, place: number) => {
  const lamps = (name: string) =>
    (uniforms[name].value as (Vector3 | Vector2)[])
      .slice(3 * place, 3 * place + 3)
      .map((value) => round(value.toArray()));
  return {
    picture: (uniforms['lampShadows'].value as (Texture | null)[])[place],
    area: (uniforms['lampShadowsArea'].value as Vector4[])[place],
    from: (uniforms['lampShadowsFrom'].value as Matrix4[])[place],
    at: lamps('shadowLampAt'),
    axis: lamps('shadowLampAxis'),
    cone: lamps('shadowLampCone'),
    power: lamps('shadowLampPower'),
  };
};

/**
 * Unrolls the loops of a shader as three.js does before it compiles one (unrollLoops in WebGLProgram.js of three.js
 * 0.187): a list of pictures may only be read at a fixed place, so each place needs its own lines.
 */
const unrolled = (glsl: string) =>
  glsl.replace(
    /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g,
    (_, start: string, end: string, snippet: string) =>
      Array.from({ length: Number(end) - Number(start) }, (_, step) =>
        snippet
          .replace(/\[\s*i\s*\]/g, `[ ${Number(start) + step} ]`)
          .replace(/UNROLLED_LOOP_INDEX/g, String(Number(start) + step)),
      ).join(''),
  );

describe('LampShadows', () => {
  it('draws the car once into a picture of the floor around it, as far as its shadows fall: 2 cm to a texel', () => {
    const { bay, car } = bayWithCar();
    const { drawings, paint } = painting();
    const shadows = new LampShadows();

    shadows.cast(car, bay, [KEY, PENDANT], paint);

    expect(drawings.length).toBe(1);
    const { minX, maxX, minZ, maxZ } = shadows.areaIn(bay) ?? {
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
    };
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

  it('leaves out the glass of a light model, which is not see-through, by its name', () => {
    const { bay, car } = bayWithCar({ glass: true });
    const pane = car.children[1] as Mesh<BoxGeometry, MeshStandardMaterial>;
    pane.material = new MeshStandardMaterial({ name: 'Glass' });
    const { shapes, paint } = painting();

    new LampShadows().cast(car, bay, [KEY], paint);

    // The cube alone, as above.
    expect(shapes[0].geometry.getIndex()?.count).toBe(36);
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

  it('lays each cast a little beside the others, spread over two texels, so that a sharp shadow gets no steps', () => {
    const { bay, car } = bayWithCar();
    const { shapes, paint } = painting();

    new LampShadows().cast(car, bay, [KEY, PENDANT], paint);

    const aside = itemsOf(shapes[0], 'aside');
    expect(aside.length).toBe(32);
    expect(aside.slice(16)).toEqual(aside.slice(0, 16));
    // Each of the 16 has a row and a column of its own in the square of 4 cm around the place where it belongs.
    for (const along of [0, 1]) {
      const places = aside.slice(0, 16).map((shift) => shift[along]);
      expect(round(places.sort((one, other) => one - other).map((place) => place * 1000))).toEqual(
        Array.from({ length: 16 }, (_, row) => (row - 7.5) * 2.5),
      );
    }
    // They do not lie along a diagonal, or an edge across it would keep its steps.
    const together = aside.slice(0, 16).reduce((sum, [x, z]) => sum + x * z, 0) / 16;
    expect(Math.abs(together)).toBeLessThan(0.2 * 0.0115 ** 2);
    // The shader moves what has fallen on the floor: a shift of the lamp would do nothing close to it.
    expect(shapes[0].material.vertexShader).toMatch(/onFloor = .* \+ aside;/);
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

  it('frees the shape that it drew once the picture is made, and keeps the picture and the shader', () => {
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

    expect(freed).toEqual(['shape']);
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

    const { minX, maxX, minZ, maxZ } = shadows.areaIn(bay) ?? {
      minX: 0,
      maxX: 1,
      minZ: 0,
      maxZ: 1,
    };
    const own = placeIn(uniforms, 0);
    expect(own.picture).toBe(pictures[0].texture);
    expect(round(own.area.toArray())).toEqual(
      round([minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ)]),
    );
    // In the bay's coordinates, with no third lamp.
    expect(own.at).toEqual([
      [-5, 7, 0],
      [-3.5, 6.63, 0],
      [0, 0, 0],
    ]);
    expect(own.axis).toEqual([round(KEY.axis.toArray()), [0, -1, 0], [0, 0, 0]]);
    // A diffuser has no cone.
    expect(own.cone).toEqual([
      [0.94, 0.5],
      [0, 0],
      [0, 0],
    ]);
    expect(own.power).toEqual([
      [3000, 2700, 2400],
      [135, 112.5, 78.75],
      [0, 0, 0],
    ]);
    // From the hall into the bay.
    expect(round(new Vector3(3.5, 0, -18).applyMatrix4(own.from).toArray())).toEqual([0, 0, 0]);
    // The four other places, for the other bays of the hall, hold none.
    expect(uniforms['lampShadows'].value).toEqual([pictures[0].texture, null, null, null, null]);
    expect(material.customProgramCacheKey()).toBe('lamp-shadows');
    expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse - hiddenLight(');
    // The point of the floor in the hall's coordinates: the shader takes it into the coordinates of each bay.
    expect(shader.vertexShader).toContain(
      'vLampShadowsAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
    );
  });

  it('looks into the picture of each of the five bays at a fixed place, as the graphics card needs it', () => {
    const { shader } = floorShader(new LampShadows());

    // Once three.js has unrolled the loop over the bays, each bay has lines of its own, and no line still names
    // a place by a number that only the loop knows.
    const fragment = unrolled(shader.fragmentShader);
    expect(fragment).not.toContain('#pragma unroll_loop');
    expect(fragment).not.toMatch(/\[\s*i\s*\]|UNROLLED_LOOP_INDEX/);
    for (let place = 0; place < 5; place++) {
      expect(fragment).toContain(`texture2D( lampShadows[ ${place} ], uv )`);
      expect(fragment).toContain(`shadowLampAt[ ${place} * 3 + 2 ]`);
    }
    expect(fragment).not.toContain('texture2D( lampShadows[ 5 ]');
    expect(fragment).toContain('uniform sampler2D lampShadows[ 5 ];');
  });

  it('works in the coordinates of a bay that is turned', () => {
    const { bay, car } = bayWithCar({ turned: true });
    const { paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);

    shadows.cast(car, bay, [KEY], paint);

    // Turned by 90°, the bay's +Z looks along the hall's +X, where the lamp is not: it stands at the bay's -Z.
    const { at, from } = placeIn(uniforms, 0);
    expect(at[0]).toEqual([0, 7, -5]);
    expect(round(new Vector3(3.5, 0, -17).applyMatrix4(from).toArray())).toEqual([-1, 0, 0]);
  });

  it('takes the shadows of a new car in its bay in place of the last, and frees the last picture', () => {
    const { bay, car } = bayWithCar();
    // A second car, where the first stood.
    const next = bayWithCar();
    const { pictures, paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);

    shadows.cast(car, bay, [KEY], paint);
    shadows.cast(next.car, bay, [KEY, PENDANT], paint);

    expect(pictures.map(({ freed }) => freed)).toEqual([true, false]);
    expect(uniforms['lampShadows'].value).toEqual([pictures[1].texture, null, null, null, null]);
    expect(placeIn(uniforms, 0).power[1]).toEqual([135, 112.5, 78.75]);
  });

  it('keeps the shadows of each bay beside those of the others, each with its own lamps and patch of floor', () => {
    const first = bayWithCar();
    const second = bayWithCar({ at: BAY_2 });
    const { pictures, paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);

    shadows.cast(first.car, first.bay, [KEY, PENDANT], paint);
    shadows.cast(second.car, second.bay, [KEY_2], paint);

    expect(pictures.map(({ freed }) => freed)).toEqual([false, false]);
    expect(uniforms['lampShadows'].value).toEqual([
      pictures[0].texture,
      pictures[1].texture,
      null,
      null,
      null,
    ]);
    const [one, two] = [placeIn(uniforms, 0), placeIn(uniforms, 1)];
    expect(round(new Vector3(3.5, 0, -18).applyMatrix4(one.from).toArray())).toEqual([0, 0, 0]);
    expect(round(new Vector3(...BAY_2).applyMatrix4(two.from).toArray())).toEqual([0, 0, 0]);
    expect(one.power).toEqual([
      [3000, 2700, 2400],
      [135, 112.5, 78.75],
      [0, 0, 0],
    ]);
    expect(two.power).toEqual([
      [3000, 2700, 2400],
      [0, 0, 0],
      [0, 0, 0],
    ]);
    // The second bay's spotlight, 5 m towards the middle of the hall from its car, in the second bay's coordinates.
    expect(two.at[0]).toEqual([5, 7, 0]);
    // Each patch lies around its own car, on the side away from its spotlight.
    const { minX, maxX, minZ, maxZ } = shadows.areaIn(second.bay) ?? {
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
    };
    expect(round(two.area.toArray())).toEqual(
      round([minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ)]),
    );
    expect(maxX).toBeLessThan(0.6);
    expect(minX).toBeLessThan(-1.4);
    expect(shadows.areaIn(first.bay)?.maxX).toBeGreaterThan(1.4);
  });

  it('casts in as many bays as the hall has, five, and none in a sixth', () => {
    const bays = Array.from({ length: 6 }, (_, bay) =>
      bayWithCar({ at: [bay % 2 ? -3.5 : 3.5, 0, -18 - 10 * bay] }),
    );
    const { drawings, pictures, paint } = painting();
    const shadows = new LampShadows();
    const { uniforms } = floorShader(shadows);

    for (const { car, bay } of bays) {
      shadows.cast(car, bay, [KEY], paint);
    }

    expect(drawings.length).toBe(5);
    expect(pictures.map(({ freed }) => freed)).toEqual([false, false, false, false, false]);
    expect(uniforms['lampShadows'].value).toEqual(pictures.map(({ texture }) => texture));
    expect(shadows.areaIn(bays[5].bay)).toBeNull();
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
    expect(shadows.areaIn(bay)).toBeNull();
    expect(shadows.areaIn(glass.bay)).toBeNull();
    expect(uniforms['lampShadows'].value).toEqual([null, null, null, null, null]);
    // A place without a patch: the shader looks no further there.
    for (const area of uniforms['lampShadowsArea'].value as Vector4[]) {
      expect(area.toArray()).toEqual([0, 0, 0, 0]);
    }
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

  it('draws every car with one material, which it shows before the first: so its shader is made once, and early', () => {
    const first = bayWithCar();
    const second = bayWithCar({ at: BAY_2 });
    const { shapes, paint } = painting();
    const shadows = new LampShadows();
    const { material: early, geometry } = shadows.sample;
    let freed = 0;
    early.addEventListener('dispose', () => freed++);

    shadows.cast(first.car, first.bay, [KEY], paint);
    shadows.cast(second.car, second.bay, [KEY_2], paint);

    expect(shapes.map(({ material }) => material === early)).toEqual([true, true]);
    // Three.js makes another shader for a shape that says other things at its corners.
    expect(Object.keys(geometry.attributes)).toEqual(Object.keys(shapes[0].geometry.attributes));
    expect(freed).toBe(0);
    shadows.dispose();
    expect(freed).toBe(1);
  });

  it('frees the picture of every bay when it is disposed', () => {
    const first = bayWithCar();
    const second = bayWithCar({ at: BAY_2 });
    const { pictures, paint } = painting();
    const shadows = new LampShadows();
    shadows.cast(first.car, first.bay, [KEY], paint);
    shadows.cast(second.car, second.bay, [KEY_2], paint);

    shadows.dispose();

    expect(pictures.map(({ freed }) => freed)).toEqual([true, true]);
    expect(shadows.areaIn(first.bay)).toBeNull();
    expect(shadows.areaIn(second.bay)).toBeNull();
  });
});
