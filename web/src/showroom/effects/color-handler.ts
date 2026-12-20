import { Color, Material } from 'three';
import { OptionEffect } from '../contract';
import { Motion } from './glides';
import { EffectHandler, Targets } from './handlers';

/**
 * Gives a target the colour of an option: a material of the car, such as the paint of the bodywork or of the
 * brake callipers, or the light wall behind it. The hex code means the colour as a screen shows it, and Three.js
 * turns it into the light that it works with. A visitor sees it glide there over 0.6 s.
 */
export class ColorHandler implements EffectHandler {
  apply(effect: OptionEffect, targets: Targets, motion: Motion): void {
    if (effect.color === null) {
      return;
    }
    const to = new Color(effect.color);
    for (const color of colorsOf(effect, targets)) {
      motion.color(color, to);
    }
  }
}

/** The colours that an effect changes. The accent light on the floor follows later in milestone 5. */
function colorsOf({ targetKind, targetName }: OptionEffect, targets: Targets): Color[] {
  switch (targetKind) {
    case 'material':
      return targets.materials(targetName).flatMap((material) => {
        const color = (material as Material & { color?: unknown }).color;
        return color instanceof Color ? [color] : [];
      });
    case 'wall':
      return targets.wallColor ? [targets.wallColor] : [];
    default:
      return [];
  }
}
