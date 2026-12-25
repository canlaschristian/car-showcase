import { OptionDto, OptionEffectDto } from '../../data/api/models';
import { rimPicture } from '../../data/car-pictures';
import { Choice } from '../../data/choices';
import { Look } from '../../ui/option-tiles';

/** The parts of a car and of its bay by which a tile shows an option. The rows of the options name them so. */
const PAINT = 'Body_Paint';
const WALL = 'Light_Wall';
const RIMS = 'Wheel_Slots';

/** The looks of a light wall, as its rows count them: 0 is the colour that goes with the paint. */
const WHITE_WALL = 1;
const STRIPED_WALL = 2;
/** As white as the engine lights it (showroom/stage/light-wall.ts). */
const WALL_WHITE = '#F2F2F2';

/**
 * How the tile of an option looks, worked out from what its rows do to the car: a colour, a shine on the paint that the
 * car has now, the light wall that it would get, or a picture of its rims. The page knows no option by its name, so a
 * new row gets its look without a change here (rule 3).
 *
 * @param choices What the car shows now.
 * @returns Nothing for an option that does none of this, such as a lamp that goes on.
 */
export function lookOf(option: OptionDto, choices: readonly Choice[], slug: string): Look | null {
  if (option.swatchHex) {
    return { kind: 'plain', color: option.swatchHex };
  }
  const { effects } = option;
  if (effects.some(({ targetName }) => targetName === RIMS)) {
    return { kind: 'picture', url: rimPicture(slug, option.code) };
  }
  const clear = numberOf(effects, PAINT, 'clearcoat');
  const metal = numberOf(effects, PAINT, 'metalness');
  const paint = colorOf(choices, PAINT);
  if (paint && (clear !== null || metal !== null)) {
    return { kind: 'shine', color: paint, clear: clear ?? 0, metal: metal ?? 0 };
  }
  const wall = colorOf(choices, WALL);
  const mode = numberOf(effects, WALL, 'mode');
  if (wall && mode !== null) {
    return mode === STRIPED_WALL
      ? { kind: 'stripes', color: wall }
      : { kind: 'plain', color: mode === WHITE_WALL ? WALL_WHITE : wall };
  }
  return null;
}

/** The colour that the car's options give one of its parts. */
const colorOf = (choices: readonly Choice[], part: string): string | null =>
  choices
    .flatMap(({ option }) => option.effects)
    .find(({ targetName, color }) => targetName === part && color !== null)?.color ?? null;

const numberOf = (
  effects: readonly OptionEffectDto[],
  part: string,
  property: string,
): number | null =>
  effects.find((each) => each.targetName === part && each.property === property)?.number ?? null;
