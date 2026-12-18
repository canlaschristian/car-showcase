import { HALL, LAMPS, MIRROR_ONLY } from '../stage/layers';
import { createStageKit } from './stage-kit';

describe('createStageKit', () => {
  it('gives High everything: bloom, a mirror at half size with hall and cars, the detailed car', () => {
    expect(createStageKit('high')).toEqual({
      bloom: true,
      paintedGlow: false,
      mirror: { share: 0.5, shows: [HALL, MIRROR_ONLY] },
      car: 'hero',
    });
  });

  it('gives Low what a weak phone can draw: no bloom, a small mirror with lamps only, the lighter car', () => {
    expect(createStageKit('low')).toEqual({
      bloom: false,
      paintedGlow: true,
      mirror: { share: 0.25, shows: [LAMPS] },
      car: 'lite',
    });
  });

  it('paints a glow on the strips exactly when there is no bloom to make one', () => {
    for (const level of ['high', 'medium', 'low'] as const) {
      const kit = createStageKit(level);

      expect(kit.paintedGlow, level).toBe(!kit.bloom);
    }
  });

  it('treats Medium like High until milestone 10', () => {
    expect(createStageKit('medium')).toEqual(createStageKit('high'));
  });

  it('lets the floor that mirrors only the cars show nothing of the room, on High and on Low', () => {
    expect(createStageKit('high', 'cars')).toEqual({
      bloom: true,
      paintedGlow: false,
      mirror: { share: 0.5, shows: [MIRROR_ONLY] },
      car: 'hero',
    });
    expect(createStageKit('low', 'cars')).toEqual({
      bloom: false,
      paintedGlow: true,
      mirror: { share: 0.25, shows: [MIRROR_ONLY] },
      car: 'lite',
    });
  });

  it('gives a matte floor no mirror image at all, on any level', () => {
    expect(createStageKit('high', 'matte')).toEqual({
      bloom: true,
      paintedGlow: false,
      mirror: null,
      car: 'hero',
    });
    expect(createStageKit('low', 'matte')).toEqual({
      bloom: false,
      paintedGlow: true,
      mirror: null,
      car: 'lite',
    });
  });

  it('hands out a set of its own each time, so that nobody changes it for the others', () => {
    createStageKit('high').mirror?.shows.push(LAMPS);

    expect(createStageKit('high').mirror?.shows).toEqual([HALL, MIRROR_ONLY]);
  });
});
