import { BuildDto, CarDto, OptionGroupDto } from './api/models';
import { Choice } from './choices';

/** Between two codes in the address. Codes hold letters, digits and hyphens only. */
const BETWEEN = '.';

/** A code of an address that the car does not offer, and the group it was meant for, if its name says so. */
export interface UnknownCode {
  code: string;
  group: OptionGroupDto | null;
}

/**
 * What an address asks for under one name, such as "v". The router hands over a list when the name stands in it twice,
 * as in "?v=side&v=top": then the first counts.
 */
export const firstOf = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * The choices for the address, "?o=paint-lagoon-blue.finish-gloss…" (section 2.3 of PLAN.md): the option of every
 * group, defaults included, so that a later change of a default does not change an old link. Option codes never
 * change, because links hold them (rule 4).
 */
export function linkOf(choices: readonly Choice[]): string {
  return choices.map(({ option }) => option.code).join(BETWEEN);
}

/** The codes of an address, each for itself. */
export const codesIn = (codes: string | undefined): string[] =>
  (codes ?? '').split(BETWEEN).filter(Boolean);

/** The choices of a saved build for the address, also those that the car does not offer any more. */
export function codesOf(build: BuildDto): string {
  return build.lines.map(({ optionCode }) => optionCode).join(BETWEEN);
}

/**
 * Reads the choices of an address back. A code that the car does not offer is named, with the group whose code it
 * starts with: that group keeps its default. Of two codes in one group the first counts.
 *
 * @returns The code of the chosen option, by the code of its group.
 */
export function readLink(
  car: CarDto,
  codes: string | undefined,
): { chosen: Record<string, string>; unknown: UnknownCode[] } {
  const chosen: Record<string, string> = {};
  const unknown: UnknownCode[] = [];
  for (const code of codesIn(codes)) {
    const group = car.optionGroups.find(({ options }) =>
      options.some((option) => option.code === code),
    );
    if (group) {
      chosen[group.code] ??= code;
    } else {
      unknown.push({
        code,
        group: car.optionGroups.find(({ code: name }) => code.startsWith(`${name}-`)) ?? null,
      });
    }
  }
  return { chosen, unknown };
}

/**
 * The codes of an address with another option in one group. It stands in front of the others, so that it counts also
 * when the car gets an option that the address asked for and that it did not have until then.
 */
export function withChoice(
  car: CarDto,
  codes: string | undefined,
  group: string,
  option: string,
): string {
  const options = car.optionGroups.find(({ code }) => code === group)?.options ?? [];
  const others = codesIn(codes).filter((code) => !options.some((each) => each.code === code));
  return [option, ...others].join(BETWEEN);
}
