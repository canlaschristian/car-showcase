import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Loading the page again, at the address where the visitor is. A test counts it instead. */
@Injectable({ providedIn: 'root' })
export class Reload {
  private readonly document = inject(DOCUMENT);

  /** Whether this page has come that way already. */
  readonly happened = performance
    .getEntriesByType('navigation')
    .some((entry) => (entry as PerformanceNavigationTiming).type === 'reload');

  now(): void {
    this.document.location.reload();
  }

  /**
   * Whether that would bring a newer version. Then the program of this page is gone from the server, because a deploy
   * came while the page was open, and nothing comes any more that the page has not loaded yet.
   */
  async bringsNewer(): Promise<boolean> {
    const program = this.document.querySelector<HTMLScriptElement>('script[type=module][src]');
    try {
      const file = program && (await fetch(program.src, { method: 'HEAD', cache: 'no-store' }));
      return file?.status === 404;
    } catch {
      // Without a connection the page that is there would be gone too.
      return false;
    }
  }
}
