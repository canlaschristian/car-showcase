import { CarDto, OptionEffectDto, OptionGroupDto } from './api/models';
import { Catalogue } from './catalogue-repository';

/** A paint colours the bodywork and the light wall behind the car, as in the seed data. */
const colour = (color: string): OptionEffectDto[] => [
  {
    targetKind: 'material',
    targetName: 'Body_Paint',
    action: 'color',
    property: null,
    color,
    number: null,
    assetPath: null,
  },
  {
    targetKind: 'wall',
    targetName: 'Light_Wall',
    action: 'color',
    property: null,
    color,
    number: null,
    assetPath: null,
  },
];

const paint: OptionGroupDto = {
  code: 'paint',
  label: 'Paint',
  control: 'swatch',
  options: [
    {
      code: 'paint-signal-red',
      label: 'Signal red',
      swatchHex: '#B5121B',
      price: 0,
      isDefault: true,
      effects: colour('#B5121B'),
    },
    {
      code: 'paint-lagoon-blue',
      label: 'Lagoon blue',
      swatchHex: '#0B4F8A',
      price: 650,
      isDefault: false,
      effects: colour('#0B4F8A'),
    },
  ],
};

function car(slug: string, make: string, model: string, year: number, basePrice: number): CarDto {
  const sourceUrl = `https://www.example.com/${slug}`;
  const power = { key: 'power', label: 'Power', number: 260, text: null, unit: 'PS', sourceUrl };
  return {
    card: {
      slug,
      make,
      model,
      variant: null,
      year,
      wallText: model.toUpperCase(),
      blurb: `A few words about the ${model}.`,
      basePrice,
      assetFolder: `cars/${slug}/v1`,
      headline: [power],
    },
    specs: [
      { key: 'engine', label: 'Engine', number: null, text: 'Flat six', unit: null, sourceUrl },
      power,
      { key: 'weight', label: 'Weight', number: 1140, text: null, unit: 'kg', sourceUrl },
    ],
    views: [],
    optionGroups: [paint],
  };
}

const cars = [
  car('porsche-911-turbo-1975', 'Porsche', '911 Turbo', 1975, 148000),
  car('bmw-m3-1986', 'BMW', 'M3', 1986, 92000),
  car('mazda-rx7-1992', 'Mazda', 'RX-7', 1992, 64000),
];

/** A small catalogue for tests, in the form of the real file. */
export const catalogue: Catalogue = {
  showroom: {
    bays: cars.map(({ card }, index) => ({
      anchor: `Bay_0${index + 1}`,
      sequence: index + 1,
      car: card,
    })),
  },
  cars,
  credits: [],
};
