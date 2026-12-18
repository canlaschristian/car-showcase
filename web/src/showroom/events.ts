/** Tells listeners what happened, without knowing who they are. */
export class Emitter<Events> {
  private readonly listeners = new Map<keyof Events, Set<(event: never) => void>>();

  /** The answer is a function that stops the listening. */
  on<K extends keyof Events>(type: K, listener: (event: Events[K]) => void): () => void {
    const ofThisType = this.listeners.get(type) ?? new Set();
    this.listeners.set(type, ofThisType);
    ofThisType.add(listener);
    return () => ofThisType.delete(listener);
  }

  emit<K extends keyof Events>(type: K, event: Events[K]): void {
    // A copy, so that a listener may leave while it is being told.
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      (listener as (event: Events[K]) => void)(event);
    }
  }

  /** Nobody hears anything after this. */
  clear(): void {
    this.listeners.clear();
  }
}
