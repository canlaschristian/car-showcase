import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { StatusStore } from './status-store';

const address = '/api/v1/status';
const second = 1000;
const minute = 60 * second;

describe('StatusStore', () => {
  let http: HttpTestingController;
  let store: StatusStore;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(StatusStore);
    pass(0);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  const pass = (milliseconds: number) => vi.advanceTimersByTime(milliseconds);

  const answer = (database: unknown, commit: unknown = '3ff66f4') =>
    http.expectOne(address).flush({ api: 'ok', database, commit });

  const shown = () => ({ api: store.api(), database: store.database() });

  describe('before the API has answered', () => {
    it('says for two seconds that it is checking', () => {
      pass(1.9 * second);

      expect(shown()).toEqual({ api: 'checking', database: 'checking' });
      expect(store.apiCommit()).toBeNull();
      http.expectOne(address);
    });

    it('then says that the API is waking up', () => {
      pass(2 * second);

      expect(shown()).toEqual({ api: 'waking', database: 'checking' });
      http.expectOne(address);
    });

    it('does not ask a second time while the first question is open', () => {
      pass(30 * second);

      http.expectOne(address);
    });
  });

  describe('when the API answers', () => {
    it('shows that everything is ok, and the commit of the API', () => {
      answer('ok', 'd5b1c86');

      expect(shown()).toEqual({ api: 'ok', database: 'ok' });
      expect(store.apiCommit()).toBe('d5b1c86');
    });

    it('never asks again once everything is ok, so that the database can sleep', () => {
      answer('ok');

      pass(60 * minute);

      http.expectNone(address);
      expect(shown()).toEqual({ api: 'ok', database: 'ok' });
    });

    it('asks every five seconds while the database is waking up', () => {
      answer('waking');
      expect(shown()).toEqual({ api: 'ok', database: 'waking' });

      pass(4.9 * second);
      http.expectNone(address);

      pass(0.1 * second);
      answer('waking');
      expect(shown()).toEqual({ api: 'ok', database: 'waking' });

      pass(5 * second);
      answer('ok');
      expect(shown()).toEqual({ api: 'ok', database: 'ok' });

      pass(5 * second);
      http.expectNone(address);
    });

    it('asks again when the database cannot be reached', () => {
      answer('unreachable');
      expect(shown()).toEqual({ api: 'ok', database: 'unreachable' });

      pass(5 * second);
      answer('ok');
      expect(shown()).toEqual({ api: 'ok', database: 'ok' });
    });
  });

  describe('when the call fails', () => {
    it.each([403, 404, 500, 502])('says after error %i that the API is not reachable', (status) => {
      http.expectOne(address).flush('', { status, statusText: 'Error' });

      expect(shown()).toEqual({ api: 'unreachable', database: 'unknown' });
    });

    it('says without a network that the API is not reachable', () => {
      http.expectOne(address).error(new ProgressEvent('error'));

      expect(shown()).toEqual({ api: 'unreachable', database: 'unknown' });
    });

    it.each([
      ['nothing', null],
      ['a text', 'ok'],
      ['another object', { hello: 'world' }],
      ['an unknown state', { api: 'ok', database: 'sleepy', commit: '3ff66f4' }],
      ['no commit', { api: 'ok', database: 'ok' }],
    ])('does not trust an answer that holds %s', (_, body) => {
      http.expectOne(address).flush(body);

      expect(shown()).toEqual({ api: 'unreachable', database: 'unknown' });
      expect(store.apiCommit()).toBeNull();
    });

    it('asks again, and recovers', () => {
      http.expectOne(address).error(new ProgressEvent('error'));

      pass(5 * second);
      answer('ok');

      expect(shown()).toEqual({ api: 'ok', database: 'ok' });
    });
  });

  describe('after three minutes', () => {
    it('stops asking and calls a database that never woke up not reachable', () => {
      for (let asked = 0; asked < 36; asked++) {
        answer('waking');
        pass(5 * second);
      }

      expect(shown()).toEqual({ api: 'ok', database: 'unreachable' });
      pass(60 * minute);
      http.expectNone(address);
    });

    it('drops an open question and calls an API that never answered not reachable', () => {
      const open = http.expectOne(address);

      pass(3 * minute);

      expect(open.cancelled).toBe(true);
      expect(shown()).toEqual({ api: 'unreachable', database: 'unknown' });
      pass(60 * minute);
      http.expectNone(address);
    });
  });
});
