import { firstOf, linkOf, readLink, withChoice } from './build-link';
import { choicesOf } from './choices';
import { SEED_CARS } from './seed.testing';

describe('the choices in the address', () => {
  const [porsche] = SEED_CARS;

  it('lists the option of every group, defaults included, in the order of the groups', () => {
    expect(linkOf(choicesOf(porsche, { rims: 'rims-mesh' }))).toBe(
      'paint-signal-red.finish-gloss.rims-mesh.caliper-black.headlights-on.taillights-on.accent-white.wall-match',
    );
  });

  it('brings every option of every car of the seed files back from the address', () => {
    for (const car of SEED_CARS) {
      for (const group of car.optionGroups) {
        for (const option of group.options) {
          const chosen = { [group.code]: option.code };

          const back = readLink(car, linkOf(choicesOf(car, chosen)));

          expect(choicesOf(car, back.chosen), `${car.card.slug}: ${option.code}`).toEqual(
            choicesOf(car, chosen),
          );
          expect(back.unknown, `${car.card.slug}: ${option.code}`).toEqual([]);
        }
      }
    }
  });

  it('reads the codes in any order', () => {
    expect(readLink(porsche, 'rims-mesh.paint-lagoon-blue').chosen).toEqual({
      rims: 'rims-mesh',
      paint: 'paint-lagoon-blue',
    });
  });

  it('names a code that the car does not have with its group, which keeps its default', () => {
    // Only the BMW offers the rims of the Porsche.
    const { chosen, unknown } = readLink(porsche, 'paint-lagoon-blue.rims-turbo');

    expect(chosen).toEqual({ paint: 'paint-lagoon-blue' });
    expect(unknown.map(({ code, group }) => `${code} in ${group?.code}`)).toEqual([
      'rims-turbo in rims',
    ]);
  });

  it('names a code that belongs to no group of the car without a group', () => {
    expect(readLink(porsche, 'sunroof-open').unknown).toEqual([
      { code: 'sunroof-open', group: null },
    ]);
  });

  it('reads an empty or missing list as no choice', () => {
    for (const codes of ['', undefined]) {
      expect(readLink(porsche, codes)).toEqual({ chosen: {}, unknown: [] });
    }
  });

  it('takes the first of the values that an address gives to one name', () => {
    // As the router hands over "?o=paint-lagoon-blue&o=rims-mesh", "?o=paint-lagoon-blue" and an address without "o".
    expect(firstOf(['paint-lagoon-blue', 'rims-mesh'])).toBe('paint-lagoon-blue');
    expect(firstOf('paint-lagoon-blue')).toBe('paint-lagoon-blue');
    expect(firstOf(undefined)).toBeUndefined();
  });

  it('keeps the first of two options of one group', () => {
    expect(readLink(porsche, 'paint-lagoon-blue.paint-night-black').chosen).toEqual({
      paint: 'paint-lagoon-blue',
    });
  });

  it('puts a choice in the place of the other options of its group, in front of what the car does not have', () => {
    const once = withChoice(
      porsche,
      'finish-matte.paint-lagoon-blue.paint-gold',
      'paint',
      'paint-night-black',
    );

    expect(once).toBe('paint-night-black.finish-matte.paint-gold');
    expect(withChoice(porsche, undefined, 'rims', 'rims-mesh')).toBe('rims-mesh');
  });
});
