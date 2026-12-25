import { Destination } from '../contract';

/**
 * The states of the camera rig (section 2.4 of PLAN.md). One object moves the camera, and it is always in
 * exactly one of them.
 */
export type RigState = 'entrance' | 'opening' | 'hall' | 'travelling' | 'at-car' | 'configuring';

/** Which states may follow each state: every way from one place to another leads through "travelling". */
const LEADS_TO: Readonly<Record<RigState, readonly RigState[]>> = {
  entrance: ['opening', 'travelling'],
  opening: ['hall', 'travelling'],
  hall: ['travelling'],
  travelling: ['entrance', 'hall', 'at-car', 'configuring'],
  'at-car': ['travelling'],
  configuring: ['travelling'],
};

/** Whether the rig may go from one state to the other. The engine refuses every other change. */
export function mayFollow(from: RigState, to: RigState): boolean {
  return LEADS_TO[from].includes(to);
}

/** Whether the camera stands at a car, on its page or in the configurator: then a drag turns the car. */
export const standsAtCar = (rig: RigState): boolean => rig === 'at-car' || rig === 'configuring';

/** The state that the rig is in once it has arrived at a place. */
export function stateAt(place: Destination): RigState {
  switch (place.at) {
    case 'entrance':
      return 'entrance';
    case 'hall':
      return 'hall';
    case 'car':
      return 'at-car';
    case 'configure':
      return 'configuring';
  }
}
