import { Component, computed, inject } from '@angular/core';
import { PAGE_COMMIT } from '../data/page-commit';
import { PartState, StatusStore } from '../data/status-store';

/** Shows whether the site works, and which version of it. */
@Component({
  selector: 'app-status-line',
  template: `
    <div role="status">
      <dl>
        <div>
          <dt>API</dt>
          <dd>{{ words[status.api()] }}</dd>
        </div>
        <div>
          <dt>Database</dt>
          <dd>{{ words[status.database()] }}</dd>
        </div>
        <div>
          <dt>Commit</dt>
          <dd>{{ commit() }}</dd>
        </div>
      </dl>
    </div>
  `,
  styles: `
    dl {
      display: grid;
      gap: 0.5rem;
      margin: 0;
    }

    dl > div {
      display: grid;
      grid-template-columns: 6rem 1fr;
    }

    dt {
      color: var(--muted);
    }

    dd {
      margin: 0;
    }

    /* Columns of a fixed width, so that nothing jumps when "waking up" becomes "ok". */
    @media (min-width: 40rem) {
      dl {
        grid-template-columns: 9rem 9rem auto;
        justify-content: start;
      }

      dl > div {
        grid-template-columns: none;
      }
    }
  `,
})
export class StatusLine {
  protected readonly status = inject(StatusStore);
  private readonly pageCommit = inject(PAGE_COMMIT);

  protected readonly words: Record<PartState, string> = {
    checking: 'checking',
    ok: 'ok',
    waking: 'waking up',
    unreachable: 'not reachable',
    unknown: 'unknown',
  };

  /** A deploy or a roll back can change only one of the two. Then both have to be visible. */
  protected readonly commit = computed(() => {
    const apiCommit = this.status.apiCommit();
    return apiCommit === null || apiCommit === this.pageCommit
      ? this.pageCommit
      : `${this.pageCommit}\u00a0(page), ${apiCommit}\u00a0(API)`;
  });
}
