/**
 * The order in which see-through things are drawn, where it matters. Three.js draws a lower number first, and
 * things with the same number from the farthest to the nearest.
 *
 * The light that a floor adds, its pools of light and its mirror image of the cars, comes before the shadows
 * under the cars, which keep 0: so a shadow darkens that light too. With the same number, which of them came
 * first would change as the visitor walks, and the shadows would flicker.
 */
export const ON_THE_FLOOR = -1;
