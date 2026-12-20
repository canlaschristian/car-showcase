import {
  MeshStandardMaterial,
  ShaderLib,
  WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { asGlass } from './glass';

/** The fragment shader that Three.js would compile for the material, after the material has changed it. */
function compiled(
  material: MeshStandardMaterial,
  fragmentShader = ShaderLib.physical.fragmentShader,
) {
  const shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(
    shader as unknown as WebGLProgramParametersWithUniforms,
    {} as WebGLRenderer,
  );
  return shader.fragmentShader;
}

describe('glass', () => {
  const glass = () =>
    new MeshStandardMaterial({
      transparent: true,
      opacity: 0.12,
      roughness: 0.05,
      depthWrite: false,
    });

  it('lets through only the light that it does not mirror, by the share that Three.js mirrors at that angle', () => {
    const material = glass();
    asGlass(material);

    const shader = compiled(material);
    const added = shader.slice(
      shader.indexOf('vec3 outgoingLight = totalDiffuse'),
      shader.indexOf('#include <opaque_fragment>'),
    );

    // The share that Three.js mirrors: about 4% seen straight on, and almost all at a glancing angle.
    expect(added).toContain(
      'vec3 mirrorsShare = material.specularColor * material.dfg.x + material.specularF90 * material.dfg.y;',
    );
    // The glass's own colour keeps the share of the file, and its mirror image is no longer dimmed by it.
    expect(added).toContain('float shown = diffuseColor.a + ( 1.0 - diffuseColor.a ) * mirrored;');
    expect(added).toContain(
      'outgoingLight = ( ( outgoingLight - totalSpecular ) * diffuseColor.a + totalSpecular ) / shown;',
    );
    expect(added).toContain('diffuseColor.a = shown;');
  });

  it('has a program of its own, apart from the same material without it', () => {
    const material = glass();

    asGlass(material);

    expect(material.customProgramCacheKey()).toBe('glass');
    expect(glass().customProgramCacheKey()).not.toBe('glass');
  });

  it('stops at the start when the shader of Three.js has changed and the line that it goes before is gone', () => {
    const material = glass();
    asGlass(material);

    expect(() => compiled(material, 'void main() {}')).toThrow(/opaque_fragment/);
  });
});
