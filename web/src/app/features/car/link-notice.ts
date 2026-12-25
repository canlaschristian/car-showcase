import { UnknownCode } from '../../data/build-link';
import { Choice } from '../../data/choices';

/** "a", "a and b", "a, b and c". */
const list = new Intl.ListFormat('en-GB');

/** A link can ask for thousands of options that the car does not have. So many of them the page names, and so much of each. */
const NAMED = 3;
const LETTERS = 30;

/** The first codes, each short enough for a line, and how many more there are. */
const named = (codes: readonly string[]): string[] => [
  ...codes
    .slice(0, NAMED)
    .map((code) => (code.length > LETTERS ? `${code.slice(0, LETTERS)}…` : code)),
  ...(codes.length > NAMED ? [`${codes.length - NAMED} more`] : []),
];

/** Says which options of a link the car does not have, and what it shows instead. Empty when it has all of them. */
export function linkNotice(
  unknown: readonly UnknownCode[],
  choices: readonly Choice[],
  model: string,
): string {
  if (unknown.length === 0) {
    return '';
  }
  const instead = choices
    .filter(
      // By code: the API's answer brings new objects for the same groups.
      ({ group, option }) =>
        option.isDefault && unknown.some((code) => code.group?.code === group.code),
    )
    .map(({ group, option }) => ` ${group.label} shows ${option.label}, its standard option.`);
  const codes = list.format(named(unknown.map(({ code }) => code)));
  return `This link asks for ${codes}, which the ${model} does not have.${instead.join('')}`;
}
