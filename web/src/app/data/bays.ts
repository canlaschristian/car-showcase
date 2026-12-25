import { BayDto } from './api/models';

/**
 * The position in the hall at which a visitor stands before a bay, as the engine counts: 1 is the first behind the
 * doors. It is the number in the name of the bay's point in the hall file, such as Bay_03 (section 3.3 of PLAN.md). So
 * it is no count of the cars: where one has left, its bay stays empty and the others keep theirs.
 */
export const hallPositionOf = ({ anchor }: BayDto): number => Number(anchor.replace('Bay_', ''));
