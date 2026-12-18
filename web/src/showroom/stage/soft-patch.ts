import { MathUtils } from 'three';

/**
 * How much there is of a soft patch at each texel of a square picture: 1 in the middle, falling smoothly to
 * exactly 0 at every edge over the given share of each side. The outer texels are 0, because the edge of the
 * shape shows them: anything else would draw a faint rectangle around the patch. The shadows under the cars
 * and the pools of light on the floor are such patches.
 *
 * @param texels Texels along each side.
 * @param fade The share of each side over which the patch fades out, for example 0.25.
 * @returns One number from 0 to 1 for each texel, row by row.
 */
export function softPatch(texels: number, fade: number): Float32Array {
  const across = Array.from({ length: texels }, (_, texel) => {
    const along = texel / (texels - 1);
    return MathUtils.smoothstep(Math.min(along, 1 - along), 0, fade);
  });
  const patch = new Float32Array(texels * texels);
  for (let y = 0; y < texels; y++) {
    for (let x = 0; x < texels; x++) {
      patch[y * texels + x] = across[x] * across[y];
    }
  }
  return patch;
}
