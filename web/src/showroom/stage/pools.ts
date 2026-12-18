import { AdditiveBlending, Color, DataTexture, LinearFilter, Mesh, MeshBasicMaterial } from 'three';
import { ON_THE_FLOOR } from './draw-order';
import { softPatch } from './soft-patch';

/** Texels along each side. The picture is stretched over metres of floor and blurs anyway, so few are enough. */
const TEXELS = 64;
/** The share of each side over which a pool fades out to nothing. */
const FADE = 0.45;

/**
 * Gives the pools of light on the floor of a gallery their material (docs/hall-brief.md). The picture of the
 * lamps lights every place of the hall the same, so the brighter floor under a lamp has to be painted: a soft
 * patch whose light is added to the floor. Light that falls on a floor comes back in the floor's colour, so a
 * pool on dark concrete is faint and one on pale wood is strong, as in a real room.
 *
 * @param pools The pools from the hall's file: one mesh of flat squares, each with texture places from 0 to 1.
 * @param floor The colour of the floor, as Three.js keeps it.
 * @param brightness How much light a pool adds in its middle, as a multiple of the floor's colour.
 * @returns The new material. Whoever frees it frees its picture (`map`) too.
 */
export function layPools(pools: Mesh, floor: Color, brightness: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    name: 'Pools',
    map: poolTexture(),
    color: floor.clone().multiplyScalar(brightness),
    // Added to the picture, so it darkens nothing and hides nothing.
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  pools.material = material;
  pools.renderOrder = ON_THE_FLOOR;
  return material;
}

/** White in the middle, black at the edges. Computed here, so it needs no canvas. */
function poolTexture(): DataTexture {
  const texels = new Uint8Array(TEXELS * TEXELS * 4);
  softPatch(TEXELS, FADE).forEach((share, texel) => {
    const light = Math.round(255 * share);
    texels.set([light, light, light, 255], texel * 4);
  });
  const texture = new DataTexture(texels, TEXELS, TEXELS);
  // A data texture shows its texels as squares unless it is told to blend them.
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
