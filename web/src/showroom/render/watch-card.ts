/**
 * Tells when the graphics card drops everything that it held for a canvas, as a phone does that runs out of memory,
 * and when the browser has brought it back. The canvas is empty then.
 *
 * @param lost Answers whether the browser shall bring it back.
 * @returns A function that stops the watching.
 */
export function watchCard(
  canvas: HTMLCanvasElement,
  lost: () => boolean,
  back: () => void,
): () => void {
  const onLost = (event: Event) => {
    if (lost()) {
      // Without this the browser leaves the canvas empty for good.
      event.preventDefault();
    }
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', back);
  return () => {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', back);
  };
}
