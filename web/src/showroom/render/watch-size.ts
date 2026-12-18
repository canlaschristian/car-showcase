/**
 * Reports the size of the canvas on the page, in CSS pixels: once at the start and after every change.
 * A hidden canvas has the size 0.
 *
 * @returns A function that stops the watching.
 */
export function watchSize(
  canvas: HTMLCanvasElement,
  report: (width: number, height: number) => void,
): () => void {
  const observer = new ResizeObserver(() => report(canvas.clientWidth, canvas.clientHeight));
  observer.observe(canvas);
  return () => observer.disconnect();
}
