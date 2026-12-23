import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Sheet } from './sheet';

@Component({
  imports: [Sheet],
  template: `
    <main style="padding-top: 200px">
      <app-sheet label="Options" [instant]="instant()">
        <div #list>Paint, finish and rims</div>
        <p>Total</p>
      </app-sheet>
    </main>
  `,
})
class Page {
  readonly instant = signal(true);
}

/** The heights that the browser of the unit tests does not work out: the page has 600 px, the list 250 of them. */
const PAGE_PX = 600;
const LIST_PX = 250;
const REST_PX = 150;

describe('Sheet', () => {
  let page: ComponentFixture<Page>;

  beforeEach(async () => {
    page = TestBed.createComponent(Page);
    await page.whenStable();
    handle().setPointerCapture = () => undefined;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const height =
        this === sheet() ? heightNow() : this === list() ? heightNow() - REST_PX : PAGE_PX;
      return new DOMRect(0, PAGE_PX - height, 390, height);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  const element = () => page.nativeElement as HTMLElement;
  const sheet = () => element().querySelector<HTMLElement>('app-sheet')!;
  const list = () => sheet().querySelector<HTMLElement>('div')!;
  const handle = () => sheet().querySelector<HTMLButtonElement>('button')!;
  const folded = () => sheet().classList.contains('folded');
  /** As the finger or the glide has it, or as its state has it. */
  const heightNow = () =>
    sheet().style.height
      ? parseFloat(sheet().style.height)
      : folded()
        ? REST_PX
        : LIST_PX + REST_PX;

  const settled = () => page.whenStable();
  const finger = async (type: string, y: number) => {
    // The browser of the unit tests has no pointer events of its own.
    const event = new MouseEvent(type, { clientY: y, button: 0, bubbles: true, cancelable: true });
    handle().dispatchEvent(Object.assign(event, { pointerId: 1 }));
    await settled();
  };
  const pull = async (from: number, to: number) => {
    await finger('pointerdown', from);
    await finger('pointermove', (from + to) / 2);
    await finger('pointermove', to);
    await finger('pointerup', to);
    // The browser sends a click after a pull with the mouse, too.
    handle().dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    await settled();
  };

  it('is open at first, and its handle says so', () => {
    expect(folded()).toBe(false);
    expect(handle().getAttribute('aria-label')).toBe('Options');
    expect(handle().getAttribute('aria-expanded')).toBe('true');
  });

  it('folds its list away on a tap on the handle, and brings it back on another', async () => {
    handle().click();
    await settled();
    expect([folded(), handle().getAttribute('aria-expanded')]).toEqual([true, 'false']);

    handle().click();
    await settled();
    expect([folded(), handle().getAttribute('aria-expanded')]).toEqual([false, 'true']);
  });

  it('goes with the finger, between its two heights', async () => {
    await finger('pointerdown', 210);
    expect(sheet().style.height).toBe('');

    await finger('pointermove', 260);
    expect(heightNow()).toBe(LIST_PX + REST_PX - 50);

    await finger('pointermove', 590);
    expect(heightNow()).toBe(REST_PX);

    await finger('pointermove', 20);
    expect(heightNow()).toBe(PAGE_PX - 200);
  });

  it('folds when it is pulled down, and opens when it is pulled up', async () => {
    await pull(210, 270);
    expect([folded(), sheet().style.height]).toEqual([true, '']);

    await pull(460, 400);
    expect([folded(), sheet().style.height]).toEqual([false, '']);
  });

  it('goes back when it was hardly pulled', async () => {
    await pull(210, 235);
    expect([folded(), sheet().style.height]).toEqual([false, '']);

    handle().click();
    await settled();
    await pull(460, 440);
    expect([folded(), sheet().style.height]).toEqual([true, '']);
  });

  it('takes a press of a key after a pull', async () => {
    await pull(210, 270);

    // As Enter does: a click without a count.
    handle().click();
    await settled();

    expect(folded()).toBe(false);
  });

  it('goes back when the browser takes the finger away', async () => {
    await finger('pointerdown', 210);
    await finger('pointermove', 400);
    await finger('pointercancel', 400);

    expect([folded(), sheet().style.height]).toEqual([false, '']);
  });

  it('takes a finger that trembles for a tap', async () => {
    await finger('pointerdown', 210);
    await finger('pointermove', 213);
    await finger('pointerup', 213);
    handle().click();
    await settled();

    expect(folded()).toBe(true);
  });

  describe('for a visitor who did not ask for less motion', () => {
    /** The glides so far. The browser of the unit tests has none of its own. */
    let glides: { from: string; to: string; end: () => void; cancelled: boolean }[];
    const latest = () => glides.at(-1)!;

    beforeEach(async () => {
      glides = [];
      Element.prototype.animate = function (frames: Keyframe[] | PropertyIndexedKeyframes | null) {
        const [from, to] = (frames as { height: string[] }).height;
        const glide = { from, to, end: () => undefined as void, cancelled: false };
        glides.push(glide);
        let cancel!: () => void;
        const finished = new Promise<void>((resolve, reject) => {
          glide.end = resolve;
          cancel = () => {
            glide.cancelled = true;
            reject(new DOMException('The user aborted a request.', 'AbortError'));
          };
        });
        return { finished, cancel } as unknown as Animation;
      };
      page.componentInstance.instant.set(false);
      await settled();
    });

    afterEach(() => delete (Element.prototype as Partial<Element>).animate);

    it('glides to its new height', async () => {
      handle().click();
      await settled();
      expect(glides).toHaveLength(1);
      expect(latest()).toMatchObject({ from: `${LIST_PX + REST_PX}px`, to: `${REST_PX}px` });
      // The list still shows while it goes.
      expect(sheet().classList.contains('moving')).toBe(true);
      expect(handle().getAttribute('aria-expanded')).toBe('false');

      latest().end();
      await vi.waitFor(() => expect(sheet().classList.contains('moving')).toBe(false));
      expect(folded()).toBe(true);
    });

    it('stands still under a finger that takes it on its way, and goes with it', async () => {
      handle().click();
      await settled();
      // Its glide has brought it so far.
      const half = 300;
      const box = new DOMRect(0, PAGE_PX - half, 390, half);
      vi.spyOn(sheet(), 'getBoundingClientRect').mockReturnValueOnce(box);

      await finger('pointerdown', 310);
      expect(latest().cancelled).toBe(true);
      expect([heightNow(), sheet().classList.contains('moving')]).toEqual([half, true]);

      await finger('pointermove', 280);
      expect(heightNow()).toBe(half + 30);
    });
  });
});
