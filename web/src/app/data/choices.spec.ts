import priceCases from '../../../../shared/price-cases.json';
import { CarDto, OptionEffectDto, OptionGroupDto } from './api/models';
import { catalogue } from './catalogue.testing';
import { choicesOf, effectsOf, priceOf, wordsOf } from './choices';
import { SEED_CARS } from './seed.testing';

/** A row of OptionEffects that gives the callipers a colour. */
const callipers = (color: string): OptionEffectDto => ({
  targetKind: 'material',
  targetName: 'Caliper_Paint',
  action: 'color',
  property: null,
  color,
  number: null,
  assetPath: null,
});

const caliper: OptionGroupDto = {
  code: 'caliper',
  label: 'Brake callipers',
  control: 'swatch',
  part: 'wheels',
  shownIn: ['detail'],
  hiddenHint: 'behind the rims',
  shortLabel: 'Calipers',
  options: [
    {
      code: 'caliper-black',
      label: 'Black',
      swatchHex: '#1A1B1E',
      price: 0,
      isDefault: true,
      effects: [callipers('#1A1B1E')],
    },
    {
      code: 'caliper-red',
      label: 'Red',
      swatchHex: '#C8102E',
      price: 400,
      isDefault: false,
      effects: [callipers('#C8102E')],
    },
  ],
};

const [first] = catalogue.cars;
const porsche: CarDto = { ...first, optionGroups: [...first.optionGroups, caliper] };
const colours = (effects: readonly OptionEffectDto[]) =>
  effects.map(({ targetName, color }) => `${targetName} ${color}`);

describe('effectsOf', () => {
  it('gives the effects of the default option of every group', () => {
    expect(colours(effectsOf(choicesOf(porsche)))).toEqual([
      'Body_Paint #B5121B',
      'Light_Wall #B5121B',
      'Caliper_Paint #1A1B1E',
    ]);
  });

  it('gives those of the chosen option instead, and keeps the defaults of the other groups', () => {
    expect(colours(effectsOf(choicesOf(porsche, { paint: 'paint-lagoon-blue' })))).toEqual([
      'Body_Paint #0B4F8A',
      'Light_Wall #0B4F8A',
      'Caliper_Paint #1A1B1E',
    ]);
  });

  it('keeps the default of a group whose chosen option the car does not have', () => {
    expect(colours(effectsOf(choicesOf(porsche, { caliper: 'caliper-gold' })))).toContain(
      'Caliper_Paint #1A1B1E',
    );
  });

  it('gives nothing for a group without a default, as long as nothing is chosen there', () => {
    const noDefault = {
      ...caliper,
      options: caliper.options.map((option) => ({ ...option, isDefault: false })),
    };

    expect(colours(effectsOf(choicesOf({ ...first, optionGroups: [noDefault] })))).toEqual([]);
  });
});

describe('choicesOf', () => {
  it('gives one option for each group: the chosen one, or the default', () => {
    const choices = choicesOf(porsche, { caliper: 'caliper-red' });

    expect(choices.map(({ group, option }) => `${group.code} ${option.code}`)).toEqual([
      'paint paint-signal-red',
      'caliper caliper-red',
    ]);
  });
});

/** A price example of shared/price-cases.json, as a car of the catalogue. */
type PriceCar = (typeof priceCases.cars)['porsche'];

function exampleCar(name: string): CarDto {
  const { basePrice, options } = (priceCases.cars as Record<string, PriceCar>)[name];
  const groups = [...new Set(options.map(({ groupCode }) => groupCode))];
  return {
    ...first,
    card: { ...first.card, basePrice },
    optionGroups: groups.map((code) => ({
      code,
      label: code,
      control: 'segmented',
      part: 'paint',
      shownIn: ['side'],
      hiddenHint: null,
      shortLabel: null,
      options: options
        .filter(({ groupCode }) => groupCode === code)
        .map((option) => ({ ...option, label: option.code, swatchHex: null, effects: [] })),
    })),
  };
}

describe('priceOf', () => {
  it.each(priceCases.cases)('gives the total of the API: $name', ({ car, chosen, total }) => {
    const example = exampleCar(car);
    const groupOf = (code: string) =>
      example.optionGroups.find(({ options }) => options.some((option) => option.code === code))!;

    const byGroup = Object.fromEntries(chosen.map((code) => [groupOf(code).code, code]));

    expect(priceOf(example, byGroup)).toBe(total);
  });
});

describe('wordsOf', () => {
  const [porsche] = SEED_CARS;
  /** What somebody would say of an option of the Porsche. */
  const said = (code: string) => {
    const group = porsche.optionGroups.find(({ options }) =>
      options.some((option) => option.code === code),
    )!;
    return wordsOf({ group, option: group.options.find((option) => option.code === code)! });
  };

  it.each([
    ['paint-lagoon-blue', 'Lagoon blue paint'],
    ['finish-metallic', 'Metallic finish'],
    ['rims-mesh', 'Mesh rims'],
  ])('names what the option is of: %s', (code, words) => {
    expect(said(code)).toBe(words);
  });

  it.each([
    ['caliper-red', 'Red calipers'],
    ['wall-stripes', 'Striped wall'],
  ])('takes the short name of a group that has one: %s', (code, words) => {
    expect(said(code)).toBe(words);
  });

  it.each([
    ['headlights-off', 'Headlights off'],
    ['taillights-on', 'Tail lights on'],
  ])('says of a switch how it stands: %s', (code, words) => {
    expect(said(code)).toBe(words);
  });
});
