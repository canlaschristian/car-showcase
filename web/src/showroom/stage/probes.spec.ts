import {
  Box3,
  Matrix4,
  MeshStandardMaterial,
  ShaderChunk,
  ShaderLib,
  Texture,
  Vector3,
  WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { Probe, Probes } from './probes';

/** As hall.py writes the two points, each with the box around it: the room of the hall, and the street before it. */
const hall: Probe = {
  at: new Vector3(0, 2, -34),
  box: new Box3(new Vector3(-8, 0, -68), new Vector3(8, 9.34, 0)),
};
const street: Probe = {
  at: new Vector3(0, 2.5, 6),
  box: new Box3(new Vector3(-11, 0, 0.6), new Vector3(11, 12, 17)),
};

/** The shaders and uniforms that Three.js would compile for the material, after the material has changed them. */
function compiled(
  material: MeshStandardMaterial,
  fragmentShader = ShaderLib.physical.fragmentShader,
) {
  const shader = {
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader,
    uniforms: {} as Record<string, { value: unknown }>,
  };
  material.onBeforeCompile(
    shader as unknown as WebGLProgramParametersWithUniforms,
    {} as WebGLRenderer,
  );
  return shader;
}

/** The uniforms of the boxes, as plain numbers. */
const boxesIn = (uniforms: Record<string, { value: unknown }>) =>
  Object.fromEntries(
    [
      'probeHallAt',
      'probeHallLow',
      'probeHallHigh',
      'probeStreetAt',
      'probeStreetLow',
      'probeStreetHigh',
    ].map((name) => [name, (uniforms[name].value as Vector3).toArray()]),
  );

describe('the mirror images of the hall and the street', () => {
  it('reads the light from around a face and its mirror image from the box that the ray goes into first', () => {
    const material = new MeshStandardMaterial();
    new Probes(hall, street).patch(material);

    const { fragmentShader } = compiled(material);

    expect(fragmentShader).not.toContain('#include <envmap_physical_pars_fragment>');
    expect(fragmentShader).toContain(
      'vec4 envMapColor = probeLight( worldNormal, ENVMAP_MAX_LOD );',
    );
    expect(fragmentShader).toContain(
      'vec4 envMapColor = probeLight( reflectVec, roughnessToMip( roughness ) );',
    );
    expect(fragmentShader).not.toContain('textureLod( envMap, envMapRotation * reflectVec');
    expect(fragmentShader).not.toContain('textureLod( envMap, envMapRotation * worldNormal');
    // It comes before Three.js's own lines, which call it.
    expect(fragmentShader.indexOf('vec4 probeLight(')).toBeGreaterThan(0);
    expect(fragmentShader.indexOf('vec4 probeLight(')).toBeLessThan(
      fragmentShader.indexOf('vec3 getIBLIrradiance('),
    );
  });

  it('knows each box and the point of its picture, in the coordinates of the hall', () => {
    const material = new MeshStandardMaterial();
    new Probes(hall, street).patch(material);

    expect(boxesIn(compiled(material).uniforms)).toEqual({
      probeHallAt: [0, 2, -34],
      probeHallLow: [-8, 0, -68],
      probeHallHigh: [8, 9.34, 0],
      probeStreetAt: [0, 2.5, 6],
      probeStreetLow: [-11, 0, 0.6],
      probeStreetHigh: [11, 12, 17],
    });
  });

  it('mirrors the street once its picture has come, and works where the hall stands in the world', () => {
    const probes = new Probes(hall, street);
    const material = new MeshStandardMaterial();
    probes.patch(material);
    const { uniforms } = compiled(material);
    expect(uniforms['probeStreetShown'].value).toBe(false);
    const picture = new Texture();

    probes.show(picture, new Matrix4().makeTranslation(10, 0, -5));

    // Every material that it changed shares these uniforms, so one call reaches all of them.
    expect(uniforms['probeStreet'].value).toBe(picture);
    expect(uniforms['probeStreetShown'].value).toBe(true);
    const fromWorld = uniforms['probeFromWorld'].value as Matrix4;
    expect(new Vector3(10, 2, -39).applyMatrix4(fromWorld).toArray()).toEqual([0, 2, -34]);
  });

  it('mirrors only the hall when the file has no point for the street, or its picture is gone', () => {
    const material = new MeshStandardMaterial();
    const withoutStreet = new Probes(hall, null);
    withoutStreet.patch(material);
    const { uniforms } = compiled(material);

    withoutStreet.show(new Texture(), new Matrix4());
    expect(uniforms['probeStreetShown'].value).toBe(false);

    const probes = new Probes(hall, street);
    probes.patch(material);
    const again = compiled(material).uniforms;
    probes.show(new Texture(), new Matrix4());
    probes.show(null, new Matrix4());
    expect(again['probeStreetShown'].value).toBe(false);
    expect(again['probeStreet'].value).toBeNull();
  });

  it('gives every material that it changes the same program, apart from that of the same material without it', () => {
    const probes = new Probes(hall, street);
    const [steel, glass] = [
      new MeshStandardMaterial(),
      new MeshStandardMaterial({ transparent: true }),
    ];

    probes.patch(steel);
    probes.patch(glass);

    expect(steel.customProgramCacheKey()).toBe('probes');
    expect(glass.customProgramCacheKey()).toBe('probes');
    expect(new MeshStandardMaterial().customProgramCacheKey()).not.toBe('probes');
  });

  it('stops at the start when the shader of Three.js has changed and a line that it replaces is gone', () => {
    const material = new MeshStandardMaterial();
    new Probes(hall, street).patch(material);
    expect(() => compiled(material, 'void main() {}')).toThrow(/envmap_physical_pars_fragment/);

    const chunks = ShaderChunk as unknown as Record<string, string>;
    const was = chunks['envmap_physical_pars_fragment'];
    chunks['envmap_physical_pars_fragment'] = '#ifdef USE_ENVMAP\n#endif';
    try {
      expect(() => compiled(material)).toThrow(
        /textureLod\( envMap, envMapRotation \* worldNormal/,
      );
    } finally {
      chunks['envmap_physical_pars_fragment'] = was;
    }
  });
});
