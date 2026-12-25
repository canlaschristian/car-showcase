import { mayFollow, RigState, stateAt } from './rig';

const ALL: RigState[] = ['entrance', 'opening', 'hall', 'travelling', 'at-car', 'configuring'];

describe('the states of the camera rig', () => {
  it('allows the changes of the table in section 2.4 of the plan, and no others', () => {
    const allowed = ALL.flatMap((from) =>
      ALL.filter((to) => mayFollow(from, to)).map((to) => `${from} → ${to}`),
    );

    expect(allowed).toEqual([
      'entrance → opening',
      'entrance → travelling',
      'opening → hall',
      'opening → travelling',
      'hall → travelling',
      'travelling → entrance',
      'travelling → hall',
      'travelling → at-car',
      'travelling → configuring',
      'at-car → travelling',
      'configuring → travelling',
    ]);
  });

  it('refuses to go from one place to another without travelling', () => {
    expect(mayFollow('hall', 'at-car')).toBe(false);
    expect(mayFollow('at-car', 'configuring')).toBe(false);
    expect(mayFollow('configuring', 'hall')).toBe(false);
    expect(mayFollow('entrance', 'hall')).toBe(false);
  });

  it('knows the state that each place ends in', () => {
    const view = {
      code: 'side',
      azimuthDeg: 0,
      elevationDeg: 4,
      distanceM: 7,
      targetHeightM: 1.1,
      fovDeg: 42,
      alongM: 0,
    };

    expect(stateAt({ at: 'entrance' })).toBe('entrance');
    expect(stateAt({ at: 'hall', position: 1.5 })).toBe('hall');
    expect(stateAt({ at: 'car', slug: 'bmw-m3-1986', view })).toBe('at-car');
    expect(stateAt({ at: 'configure', slug: 'bmw-m3-1986', view })).toBe('configuring');
  });
});
