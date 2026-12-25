/**
 * What this browser keeps for the next visit, as text under a name (localStorage). One that keeps nothing for a page, as
 * some do in a private window, refuses both: then it is as if there had been no visit before.
 */
export function readKept(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}

/** Keeps a text in place of the one before it. Without one it forgets the name. */
export function keep(name: string, text: string | null): void {
  try {
    if (text === null) {
      localStorage.removeItem(name);
    } else {
      localStorage.setItem(name, text);
    }
  } catch {
    // Then it holds for this visit.
  }
}
