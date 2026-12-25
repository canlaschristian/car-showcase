import { OptionEffectDto } from './api/models';

/** What a row does to its target, in words: mostly the colour that it gives. */
export const valueOf = ({ color, assetPath, property, action, number }: OptionEffectDto): string =>
  color ?? assetPath ?? `${property ?? action} ${number ?? ''}`.trim();
