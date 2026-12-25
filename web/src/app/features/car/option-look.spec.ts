import { CarDto, OptionDto, OptionEffectDto } from '../../data/api/models';
import { choicesOf } from '../../data/choices';
import { SEED_CARS } from '../../data/seed.testing';
import { lookOf } from './option-look';

const [porsche] = SEED_CARS;

/** The option of a car with this code. */
const option = (code: string, car: CarDto = porsche): OptionDto =>
  car.optionGroups.flatMap(({ options }) => options).find((each) => each.code === code)!;

/** The look of an option on a car that shows these. */
const look = (code: string, chosen: Record<string, string> = {}, car = porsche) =>
  lookOf(option(code, car), choicesOf(car, chosen), car.card.slug);

describe('lookOf', () => {
  const blue = { paint: 'paint-lagoon-blue' };

  it('shows a colour as the row says it', () => {
    expect(look('paint-paper-white')).toEqual({ kind: 'plain', color: '#E9EBEE' });
    expect(look('accent-amber')).toEqual({ kind: 'plain', color: '#FFB066' });
  });

  it('shows a finish on the paint that the car has now', () => {
    expect(look('finish-gloss')).toEqual({
      kind: 'shine',
      color: '#B5121B',
      clear: 1,
      metal: 0,
    });
    expect(look('finish-metallic', blue)).toEqual({
      kind: 'shine',
      color: '#0B4F8A',
      clear: 1,
      metal: 0.7,
    });
    expect(look('finish-matte', blue)).toMatchObject({ clear: 0, metal: 0 });
  });

  it('shows a light wall in the colour that it would have, white or with stripes', () => {
    // The wall of a blue car is a lighter blue than its paint.
    expect(look('wall-match', blue)).toEqual({ kind: 'plain', color: '#1E78D2' });
    expect(look('wall-white', blue)).toEqual({ kind: 'plain', color: '#F2F2F2' });
    expect(look('wall-stripes', blue)).toEqual({ kind: 'stripes', color: '#1E78D2' });
  });

  it('shows rims in a picture of the wheel of this very car', () => {
    expect(look('rims-mesh')).toEqual({
      kind: 'picture',
      url: '/preview/rims-v1/porsche-911-turbo-1975-rims-mesh.webp',
    });
  });

  it('knows no look for an option that only switches a lamp', () => {
    expect(look('headlights-off')).toBeNull();
  });

  it('knows none either where the car has no paint to show it on', () => {
    const shine = (property: string, number: number): OptionEffectDto => ({
      targetKind: 'material',
      targetName: 'Body_Paint',
      action: 'number',
      property,
      number,
      color: null,
      assetPath: null,
    });
    const satin = { ...option('finish-gloss'), effects: [shine('clearcoat', 0.5)] };

    expect(lookOf(satin, [], porsche.card.slug)).toBeNull();
  });

  it('knows one for every option of the seed files that a tile shows', () => {
    const without = SEED_CARS.flatMap((car) =>
      car.optionGroups
        .filter(({ control }) => control !== 'toggle')
        .flatMap(({ options }) => options)
        .filter((each) => !lookOf(each, choicesOf(car), car.card.slug))
        .map(({ code }) => `${car.card.slug} ${code}`),
    );

    expect(without).toEqual([]);
  });
});
