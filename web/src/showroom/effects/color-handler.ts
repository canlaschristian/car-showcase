import { Color, Material } from 'three';
import { PartIndex } from '../cars/part-index';
import { OptionEffect } from '../contract';
import { Motion } from './glides';
import { EffectHandler } from './handlers';

/**
 * Gives a material of the car the colour of an option: the paint of the bodywork, say, or of the brake callipers.
 * The hex code means the colour as a screen shows it, and Three.js turns it into the light that it works with.
 * A visitor sees it glide there over 0.6 s.
 */
export class ColorHandler implements EffectHandler {
  apply(effect: OptionEffect, parts: PartIndex, motion: Motion): void {
    // The light wall and the accent light on the floor follow later in milestone 5.
    if (effect.targetKind !== 'material' || effect.color === null) {
      return;
    }
    const to = new Color(effect.color);
    for (const material of parts.materials(effect.targetName)) {
      const color = (material as Material & { color?: unknown }).color;
      if (color instanceof Color) {
        motion.color(color, to);
      }
    }
  }
}
