import { CarDto, CarViewDto, OptionEffectDto, OptionGroupDto } from './api/models';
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
  part: 'paint',
  shownIn: ['three-quarter', 'front', 'side', 'rear', 'top', 'detail'],
  hiddenHint: null,
  shortLabel: null,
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

/** The views of a car, in the order of the seed files: a visitor arrives at the first one. */
export const VIEWS: CarViewDto[] = [
  ['three-quarter', 'Three-quarter', 34, 5, 7.4, 1, 42, 0],
  ['front', 'Front', 70, 5, 6.4, 0.85, 42, 0],
  ['side', 'Side', 0, 4, 7, 1.1, 42, 0],
  ['rear', 'Rear', -60, 7, 6.8, 1, 42, 0],
  ['top', 'Top', 0, 80, 4.6, 0.4, 55, 0],
  ['detail', 'Detail', 12, 3, 6, 0.6, 26, 1.28],
].map(([code, label, azimuthDeg, elevationDeg, distanceM, targetHeightM, fovDeg, alongM]) => ({
  code: code as string,
  label: label as string,
  shortLabel: code === 'three-quarter' ? '¾' : null,
  azimuthDeg: azimuthDeg as number,
  elevationDeg: elevationDeg as number,
  distanceM: distanceM as number,
  targetHeightM: targetHeightM as number,
  fovDeg: fovDeg as number,
  alongM: alongM as number,
}));

function car(slug: string, make: string, model: string, year: number, basePrice: number): CarDto {
  const sourceUrl = `https://www.example.com/${slug}`;
  const figure = (key: string, label: string, number: number, unit: string) => ({
    key,
    label,
    number,
    text: null,
    unit,
    sourceUrl,
  });
  const power = figure('power', 'Power', 260, 'PS');
  // The four figures of the info card, as the seed marks them.
  const headline = [
    power,
    figure('zero-to-100', '0 to 100 km/h', 5.5, 's'),
    figure('top-speed', 'Top speed', 250, 'km/h'),
    figure('weight', 'Weight', 1140, 'kg'),
  ];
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
      headline,
    },
    specs: [
      { key: 'engine', label: 'Engine', number: null, text: 'Flat six', unit: null, sourceUrl },
      ...headline,
    ],
    views: VIEWS,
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

/** The same once the BMW has left: its bay stays empty, and the other cars keep theirs. */
export const withoutTheBmw: Catalogue = {
  ...catalogue,
  showroom: { bays: catalogue.showroom.bays.filter(({ car }) => car.slug !== 'bmw-m3-1986') },
  cars: cars.filter(({ card }) => card.slug !== 'bmw-m3-1986'),
};
