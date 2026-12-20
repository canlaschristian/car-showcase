import {
  Color,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  NoColorSpace,
  RedFormat,
  ShaderLib,
  Texture,
  Vector3,
  Vector4,
} from 'three';
import { WallInLayer, WallsLight } from './walls-light';

/** The walls of the hall as bake.py lays their light: 1 and 4 in the first layer, 2 and 5 in the second, 3 alone. */
const walls: WallInLayer[] = [
  { point: 'Wall_Bay_01', layer: 0, along: 18 },
  { point: 'Wall_Bay_02', layer: 1, along: 28 },
  { point: 'Wall_Bay_03', layer: 2, along: 38 },
  { point: 'Wall_Bay_04', layer: 0, along: 48 },
  { point: 'Wall_Bay_05', layer: 1, along: 58 },
];

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

/** What three.js does with a material before it compiles it: here with the shader of a plain material. */
function compile(light: WallsLight): Shader {
  const material = new MeshBasicMaterial();
  light.patch(material);
  const shader: Shader = {
    uniforms: {},
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
  };
  material.onBeforeCompile(shader as never, {} as never);
  return shader;
}

describe('WallsLight', () => {
  let light: WallsLight;
  let shader: Shader;

  beforeEach(() => {
    light = new WallsLight(walls, 0.4, new Matrix4());
    shader = compile(light);
  });

  const tints = () => shader.uniforms['wallTints'].value as Vector3[];
  const splits = () => shader.uniforms['wallSplits'].value as number[];
  const rgb = (vector: Vector3) => vector.toArray().map((value) => Math.round(value * 1000) / 1000);

  it('adds the light of the walls to the baked light of a plain material, before its shadows', () => {
    const fragment = shader.fragmentShader;
    const added = fragment.indexOf(
      'reflectedLight.indirectDiffuse += wallsLight( vLightMapUv, vWallsAlong );',
    );

    expect(added).toBeGreaterThan(fragment.indexOf('lightMapTexel.rgb * lightMapIntensity'));
    expect(added).toBeLessThan(fragment.indexOf('#include <aomap_fragment>'));
    expect(fragment).toContain('uniform sampler2D wallsMap;');
    expect(shader.vertexShader).toMatch(/#include <project_vertex>\s+vWallsAlong = /);
  });

  it('hands the shader its picture, the scale of its light, and where each colour lies', () => {
    expect(Object.keys(shader.uniforms).sort()).toEqual([
      'wallSplits',
      'wallTints',
      'wallsAlong',
      'wallsMap',
      'wallsScale',
    ]);
    expect(shader.uniforms['wallsScale'].value).toBe(0.4);
    expect(tints()).toHaveLength(6);
    expect(splits()).toHaveLength(3);
  });

  it('is dark until a wall glows', () => {
    expect(tints().map(rgb)).toEqual(Array.from({ length: 6 }, () => [0, 0, 0]));
  });

  it('gives the nearer wall of a layer its first colour and the farther its second, split halfway between them', () => {
    light.glow('Wall_Bay_01', new Color(1, 0.5, 0), 0.5);
    light.glow('Wall_Bay_04', new Color(0, 0, 1), 1);

    expect(rgb(tints()[0])).toEqual([0.5, 0.25, 0]);
    expect(rgb(tints()[1])).toEqual([0, 0, 1]);
    expect(splits()[0]).toBe(33);
    expect(splits()[1]).toBe(43);
  });

  it('gives a wall alone in its layer both colours of the layer', () => {
    light.glow('Wall_Bay_03', new Color(1, 1, 1), 0.25);

    expect(rgb(tints()[4])).toEqual([0.25, 0.25, 0.25]);
    expect(rgb(tints()[5])).toEqual([0.25, 0.25, 0.25]);
  });

  it('changes the same colours in every material it patched, without compiling them again', () => {
    const other = compile(light);

    light.glow('Wall_Bay_02', new Color(0, 1, 0), 1);

    expect(rgb((other.uniforms['wallTints'].value as Vector3[])[2])).toEqual([0, 1, 0]);
    expect(other.uniforms['wallTints']).toBe(shader.uniforms['wallTints']);
  });

  it('measures along the hall from the doors inwards, in the hall itself, also when the hall is moved', () => {
    const plane = (moved: Matrix4) =>
      compile(new WallsLight(walls, 0.4, moved)).uniforms['wallsAlong'].value as Vector4;
    const along = (moved: Matrix4, world: Vector3) =>
      plane(moved).dot(new Vector4(world.x, world.y, world.z, 1));

    // The hall lies along -z: the first wall, 18 m in, stands at z -18.
    expect(along(new Matrix4(), new Vector3(7.65, 0, -18))).toBeCloseTo(18);
    expect(along(new Matrix4().makeTranslation(0, 0, -10), new Vector3(7.65, 0, -28))).toBeCloseTo(
      18,
    );
  });

  it('reads its picture as one channel of plain numbers, top row first, without smaller copies', () => {
    const picture = new Texture();

    light.use(picture);

    expect(shader.uniforms['wallsMap'].value).toBe(picture);
    expect(picture).toMatchObject({
      format: RedFormat,
      colorSpace: NoColorSpace,
      flipY: false,
      generateMipmaps: false,
      minFilter: LinearFilter,
    });
  });

  it('frees its picture', () => {
    const picture = new Texture();
    let freed = 0;
    picture.addEventListener('dispose', () => freed++);
    light.use(picture);

    light.dispose();

    expect(freed).toBe(1);
  });

  it('says so when three.js no longer has the lines that it adds to', () => {
    const material = new MeshBasicMaterial();
    light.patch(material);
    const changed = {
      uniforms: {},
      vertexShader: 'void main() {}',
      fragmentShader: 'void main() {}',
    };

    expect(() => material.onBeforeCompile(changed as never, {} as never)).toThrow(
      /#include <common>/,
    );
  });
});
