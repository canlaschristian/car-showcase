import { OptionEffect } from '../contract';
import { EffectHandler, Targets } from './handlers';

/**
 * Lays the picture of an option on a material (section 2.6 of PLAN.md), such as a livery on the paint, once the
 * picture has come. No option of the seed data uses it yet.
 */
export class TextureHandler implements EffectHandler {
  apply({ targetName, assetPath }: OptionEffect, targets: Targets): boolean {
    if (assetPath === null || !targets.pictures) {
      return false;
    }
    const materials = targets.materials(targetName);
    for (const material of materials) {
      targets.pictures.lay(material, 'map', assetPath);
    }
    return materials.length > 0;
  }
}
