import { Turned } from '../../showroom/contract';

/** Up to so many degrees from its middle one looks at the side of a car, and from so many on at its front or its rear. */
const SIDE_DEG = 20;
const END_DEG = 55;
/** From so many degrees on one looks at it from above, and from high above. The stored views begin at 3° to 5°. */
const ABOVE_DEG = 10;
const HIGH_ABOVE_DEG = 60;
/** From this share of the whole zoom on a car is a little closer, and close. A step of a button is a fifth of it. */
const CLOSER = 0.1;
const CLOSE = 0.6;

/**
 * From where a car is seen that somebody has turned and zoomed, in words, such as "from the front corner, from above,
 * close". The stored views have names of their own.
 *
 * @param isAtTheWheels Whether they have turned it in its close view.
 */
export function seenFrom(
  { azimuthDeg, elevationDeg, zoom }: Turned,
  isAtTheWheels = false,
): string {
  const around = Math.abs(azimuthDeg);
  const end = azimuthDeg > 0 ? 'front' : 'rear';
  const place = around < SIDE_DEG ? 'side' : around < END_DEG ? `${end} corner` : end;
  const words = [`from the ${place}`];
  if (elevationDeg >= ABOVE_DEG) {
    words.push(elevationDeg < HIGH_ABOVE_DEG ? 'from above' : 'from high above');
  }
  if (isAtTheWheels) {
    words.push('close to its wheels');
  } else if (zoom >= CLOSER) {
    words.push(zoom < CLOSE ? 'a little closer' : 'close');
  }
  return words.join(', ');
}
