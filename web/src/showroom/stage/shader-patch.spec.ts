import { MeshBasicMaterial } from 'three';
import { insert, patchShader, ShaderPatch, swap } from './shader-patch';

/** What onBeforeCompile gets: here only the part of a shader that the patches change. */
const shaderOf = (fragmentShader: string) =>
  ({ uniforms: {}, vertexShader: '', fragmentShader }) as unknown as Parameters<
    MeshBasicMaterial['onBeforeCompile']
  >[0];

/** A patch that writes its name at the end of the fragment shader. */
const signing = (name: string): ShaderPatch => ({
  name,
  change: (shader) => {
    shader.fragmentShader += ` ${name}`;
  },
});

const compile = (material: MeshBasicMaterial, source = 'main') => {
  const shader = shaderOf(source);
  material.onBeforeCompile(shader, {} as never);
  return shader.fragmentShader;
};

describe('patchShader', () => {
  it('changes the shader of a material as each patch says, in the order the patches came', () => {
    const material = new MeshBasicMaterial();

    patchShader(material, signing('walls'));
    patchShader(material, signing('shadows'));

    expect(compile(material)).toBe('main walls shadows');
  });

  it('replaces a patch of the same name, so that a material never takes one twice', () => {
    const material = new MeshBasicMaterial();
    patchShader(material, signing('walls'));
    patchShader(material, signing('shadows'));

    patchShader(material, { name: 'walls', change: (shader) => (shader.fragmentShader += ' new') });

    expect(compile(material)).toBe('main shadows new');
  });

  it('names the program after its patches, so that materials with the same changes share one', () => {
    const one = new MeshBasicMaterial();
    const other = new MeshBasicMaterial({ color: 'red' });
    const plain = new MeshBasicMaterial();

    for (const material of [one, other]) {
      patchShader(material, signing('walls'));
      patchShader(material, signing('shadows'));
    }

    expect(one.customProgramCacheKey()).toBe('walls+shadows');
    expect(other.customProgramCacheKey()).toBe(one.customProgramCacheKey());
    expect(plain.customProgramCacheKey()).not.toBe(one.customProgramCacheKey());
  });

  it('asks Three.js for the new program', () => {
    const material = new MeshBasicMaterial();
    const before = material.version;

    patchShader(material, signing('walls'));

    expect(material.version).toBeGreaterThan(before);
  });

  it('leaves the patches of other materials alone', () => {
    const one = new MeshBasicMaterial();
    const other = new MeshBasicMaterial();
    patchShader(one, signing('walls'));

    patchShader(other, signing('shadows'));

    expect(compile(one)).toBe('main walls');
    expect(compile(other)).toBe('main shadows');
  });
});

describe('insert', () => {
  const source = 'one\n#include <aomap_fragment>\ntwo';

  it('puts lines before or after a line of Three.js', () => {
    expect(insert(source, '#include <aomap_fragment>', '\nbefore\n', 'before', 'A test')).toBe(
      'one\n\nbefore\n#include <aomap_fragment>\ntwo',
    );
    expect(insert(source, '#include <aomap_fragment>', '\nafter', 'after', 'A test')).toBe(
      'one\n#include <aomap_fragment>\nafter\ntwo',
    );
  });

  it('fails when Three.js no longer has the line, and names what needs it', () => {
    expect(() => insert(source, '#include <common>', 'x', 'after', 'The test')).toThrow(
      'The test needs the line "#include <common>" in three.js\'s shader.',
    );
  });
});

describe('swap', () => {
  it('puts other lines in the place of each line of three.js that it names', () => {
    expect(swap('a = read( map ); b = read( map );', 'read( map )', 'mine()', 'A test')).toBe(
      'a = mine(); b = mine();',
    );
  });

  it('fails when three.js no longer has that line, and says what needs it', () => {
    expect(() => swap('a = read( map );', 'read( other )', 'mine()', 'A test')).toThrow(
      'A test needs the line "read( other )" in three.js\'s shader.',
    );
  });
});
