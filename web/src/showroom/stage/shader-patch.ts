import { Material, WebGLProgramParametersWithUniforms } from 'three';

/**
 * A few lines that a part of the engine adds to the shaders of Three.js' own materials, just before the graphics
 * card gets them (onBeforeCompile). Several can change one material: the floor, for example, takes the light walls'
 * light and the shadows of the car.
 */
export interface ShaderPatch {
  /** The same for every material that it changes: Three.js keeps one program for each set of names. */
  readonly name: string;
  change(shader: WebGLProgramParametersWithUniforms): void;
}

const patched = new WeakMap<Material, readonly ShaderPatch[]>();

/**
 * Lets a material's shaders take a change after those it took before. A patch of the same name replaces its last
 * one. The material asks for its new program the next time it is drawn.
 */
export function patchShader(material: Material, patch: ShaderPatch): void {
  const patches = [
    ...(patched.get(material) ?? []).filter(({ name }) => name !== patch.name),
    patch,
  ];
  patched.set(material, patches);
  material.onBeforeCompile = (shader) => {
    for (const each of patches) {
      each.change(shader);
    }
  };
  const program = patches.map(({ name }) => name).join('+');
  material.customProgramCacheKey = () => program;
  material.needsUpdate = true;
}

/**
 * The shader, or a part of one, with other lines in the place of each line of Three.js that it names. It fails
 * when Three.js no longer has that line.
 *
 * @param needs What needs the line, for the message: for example "The mirror images".
 */
export function swap(source: string, line: string, lines: string, needs: string): string {
  if (!source.includes(line)) {
    throw new Error(`${needs} needs the line "${line}" in three.js's shader.`);
  }
  return source.split(line).join(lines);
}

/**
 * The shader with lines put next to a line of Three.js. It fails when Three.js no longer has that line.
 *
 * @param needs What needs the line, for the message: for example "The light walls' light".
 */
export function insert(
  source: string,
  line: string,
  lines: string,
  where: 'before' | 'after',
  needs: string,
): string {
  const at = source.indexOf(line);
  if (at < 0) {
    throw new Error(`${needs} needs the line "${line}" in three.js's shader.`);
  }
  return where === 'after'
    ? source.slice(0, at + line.length) + lines + source.slice(at + line.length)
    : source.slice(0, at) + lines + source.slice(at);
}
