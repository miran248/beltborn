export interface FocusableControl {
  id: string;
  element: HTMLElement;
  isEnabled: () => boolean;
}

/**
 * Reusable focus navigation for DOM overlays. Focus is drawn with a custom
 * class instead of native DOM focus so browser arrow handling cannot double-fire.
 */
export class FocusNav {
  private index = 0;
  private active = true;

  constructor(private readonly controls: FocusableControl[]) {}

  reset(): void {
    this.index = this.firstEnabledIndex();
    this.apply();
  }

  refresh(): void {
    if (this.controls.length === 0) return;
    const current = this.controls[this.index];
    if (!current || !current.isEnabled()) {
      this.index = this.firstEnabledIndex();
    }
    this.apply();
  }

  move(direction: -1 | 1): void {
    const count = this.controls.length;
    if (count === 0) return;
    const base = ((this.index % count) + count) % count;
    for (let step = 1; step <= count; step += 1) {
      const candidate =
        ((base + direction * step) % count + count) % count;
      const control = this.controls[candidate];
      if (control && control.isEnabled()) {
        this.index = candidate;
        this.apply();
        return;
      }
    }
    this.apply();
  }

  focus(id: string): void {
    const index = this.controls.findIndex((control) => control.id === id);
    if (index < 0) return;
    const control = this.controls[index];
    if (!control || !control.isEnabled()) return;
    this.index = index;
    this.apply();
  }

  activate(): boolean {
    const control = this.controls[this.index];
    if (!control || !control.isEnabled()) return false;
    control.element.click();
    return true;
  }

  setVisible(visible: boolean): void {
    this.active = visible;
    this.apply();
  }

  private firstEnabledIndex(): number {
    const index = this.controls.findIndex((control) => control.isEnabled());
    return index >= 0 ? index : 0;
  }

  private apply(): void {
    this.controls.forEach((control, index) => {
      control.element.classList.toggle(
        'focused-nav',
        this.active && index === this.index && control.isEnabled(),
      );
    });
  }
}
