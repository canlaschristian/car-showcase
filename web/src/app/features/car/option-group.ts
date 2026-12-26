import { booleanAttribute, Component, computed, inject, input } from '@angular/core';
import { OptionDto, OptionGroupDto } from '../../data/api/models';
import { BuildStore } from '../../data/build-store';
import { OptionTiles } from '../../ui/option-tiles';
import { priceText } from '../../ui/price-pipe';
import { Switch } from '../../ui/switch';
import { lookOf } from './option-look';
import { OutOfSight } from './out-of-sight';

/**
 * A group of the car's options with the control that the database asks for: a switch for what is on or off, and tiles
 * for everything else.
 */
@Component({
  selector: 'app-option-group',
  imports: [OptionTiles, Switch],
  template: `
    @let each = group();
    @if (each.control === 'toggle') {
      <app-switch
        boxed
        [name]="each.code"
        [label]="each.label"
        [hint]="price()"
        [on]="chosen()?.code === each.options[0].code"
        (flip)="flip()"
      />
    } @else {
      <app-option-tiles
        [name]="each.code"
        [label]="each.label"
        [brief]="each.shortLabel"
        [named]="named()"
        [options]="tiles()"
        [chosen]="chosen()?.code"
        (choose)="choose($event)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class OptionGroup {
  private readonly build = inject(BuildStore);
  private readonly outOfSight = inject(OutOfSight);

  readonly group = input.required<OptionGroupDto>();
  /** Whether its heading shows also where the panel has little height. */
  readonly named = input(false, { transform: booleanAttribute });

  /** The option that the car shows. */
  protected readonly chosen = computed(
    () => this.build.choices().find(({ group }) => group.code === this.group().code)?.option,
  );
  protected readonly tiles = computed(() => {
    const choices = this.build.choices();
    const slug = this.build.slug() ?? '';
    return this.group().options.map((option) => ({
      code: option.code,
      label: option.label,
      price: option.price,
      look: lookOf(option, choices, slug),
    }));
  });
  /** What it costs to have it on, when that costs something. */
  protected readonly price = computed(() => {
    const [on] = this.group().options;
    return on.price > 0 ? `+ ${priceText(on.price)}` : undefined;
  });

  /** A switch is on while the car shows the first option: the order in the database decides which one that is. */
  protected flip(): void {
    const [on, off] = this.group().options as [OptionDto, OptionDto];
    this.choose((this.chosen()?.code === on.code ? off : on).code);
  }

  protected choose(option: string): void {
    this.build.choose(this.group().code, option);
    this.outOfSight.tell(option);
  }
}
