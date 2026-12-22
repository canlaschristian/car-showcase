import { Color, Material } from 'three';
import { OptionEffect } from '../contract';
import { Motion } from './glides';
import { EffectHandler, Targets } from './handlers';

/**
 * Gives a target the colour of an option: a material of the car, such as the paint of the bodywork or of the
 * brake callipers, the light wall behind it, or the accent light around it. The hex code means the colour as a
 * screen shows it, and Three.js turns it into the light that it works with. A visitor sees it glide there over
 * 0.6 s.
 */
export class ColorHandler implements EffectHandler {
  apply(effect: OptionEffect, targets: Targets, motion: Motion): boolean {
    if (effect.color === null) {
      return false;
    }
    const to = new Color(effect.color);
    const colors = colorsOf(effect, targets);
    for (const color of colors) {
      motion.color(color, to);
    }
    return colors.length > 0;
  }
}

/**
 * The colours that an effect changes. Of the glowing materials, only the accent light around the car takes a
 * colour: the car's own lamps glow in theirs, white in front and red behind, at the strength of their option.
 */
function colorsOf({ targetKind, targetName }: OptionEffect, targets: Targets): Color[] {
  switch (targetKind) {
    case 'material':
      return targets.materials(targetName).flatMap((material) => {
        const color = (material as Material & { color?: unknown }).color;
        return color instanceof Color ? [color] : [];
      });
    case 'wall':
      return targets.wall ? [targets.wall.color] : [];
    case 'light':
      return targetName === 'Accent_Glow' && targets.accent ? [targets.accent.color] : [];
    default:
      return [];
  }
}
