import {
  MeshStandardMaterial,
  ShaderLib,
  WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { withOcclusion } from './occlusion';
import { patchShader } from './shader-patch';

/** The shaders that Three.js would compile for the material, after the material has changed them. */
function compiled(
  material: MeshStandardMaterial,
  {
    vertexShader = ShaderLib.physical.vertexShader,
    fragmentShader = ShaderLib.physical.fragmentShader,
  } = {},
) {
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, {} as WebGLRenderer);
  return shader;
}

describe('the light around steel, in its narrow channels', () => {
  it('comes from a copy of the material that keeps its look, and leaves the material as it was', () => {
    const steel = new MeshStandardMaterial({
      name: 'Hall_Steel',
      color: '#383E42',
      roughness: 0.4,
    });

    const shaded = withOcclusion(steel);

    expect(shaded).not.toBe(steel);
    expect([shaded.name, shaded.color.getHexString(), shaded.roughness]).toEqual([
      'Hall_Steel',
      '383e42',
      0.4,
    ]);
    expect(compiled(steel).vertexShader).not.toContain('_occlusion');
  });

  it('takes the share of the light around that reaches each corner of the shape, as the file gives it', () => {
    const { vertexShader } = compiled(withOcclusion(new MeshStandardMaterial()));

    expect(vertexShader).toContain('attribute float _occlusion;');
    expect(vertexShader.indexOf('vOcclusion = _occlusion;')).toBeGreaterThan(
      vertexShader.indexOf('#include <begin_vertex>'),
    );
  });

  it('dims the light from around by that share, as a picture of occlusion would, and not the light of lamps', () => {
    const { fragmentShader } = compiled(withOcclusion(new MeshStandardMaterial()));
    const added = fragmentShader.slice(
      fragmentShader.indexOf('#include <aomap_fragment>'),
      fragmentShader.indexOf('vec3 totalDiffuse'),
    );

    expect(added).toContain('reflectedLight.indirectDiffuse *= vOcclusion;');
    expect(added).toContain(
      'reflectedLight.indirectSpecular *= computeSpecularOcclusion( occlusionNV, vOcclusion, material.roughness );',
    );
    expect(added).not.toMatch(/reflectedLight\.direct/);
  });

  it('keeps its occlusion when another part of the engine changes the shader too, as the mirror images do', () => {
    const shaded = withOcclusion(new MeshStandardMaterial());

    patchShader(shaded, {
      name: 'mirrors',
      change: (shader) => (shader.fragmentShader += '\n// mirrors'),
    });

    const { vertexShader, fragmentShader } = compiled(shaded);
    expect(vertexShader).toContain('vOcclusion = _occlusion;');
    expect(fragmentShader).toContain('reflectedLight.indirectDiffuse *= vOcclusion;');
    expect(fragmentShader.endsWith('// mirrors')).toBe(true);
    expect(shaded.customProgramCacheKey()).toBe('occlusion+mirrors');
  });

  it('has a program of its own, apart from the material that it copies', () => {
    const steel = new MeshStandardMaterial();

    expect(withOcclusion(steel).customProgramCacheKey()).not.toBe(steel.customProgramCacheKey());
  });

  it('stops at the start when the shader of Three.js has changed and a step that it follows is gone', () => {
    const shaded = withOcclusion(new MeshStandardMaterial());

    expect(() => compiled(shaded, { vertexShader: 'void main() {}' })).toThrow(/begin_vertex/);
    expect(() => compiled(shaded, { fragmentShader: 'void main() {}' })).toThrow(/aomap_fragment/);
  });
});
