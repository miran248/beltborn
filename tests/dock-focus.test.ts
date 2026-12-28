import { describe, expect, it } from 'vitest';
import {
  DOCK_DEFAULT_FOCUS_ID,
  dockDefaultFocusIndex,
  dockFocusOrder,
  preferredEnabledIndex,
  type DockFocusItem,
} from '../src/ui/dockFocus';
import { FocusNav, type FocusableControl } from '../src/ui/focusNav';

class FakeElement {
  focused = false;
  clicks = 0;
  classList = {
    toggle: (name: string, force?: boolean): void => {
      if (name === 'focused-nav') this.focused = force === true;
    },
  };
  click(): void {
    this.clicks += 1;
  }
}

interface TestControl extends FocusableControl {
  enabled: boolean;
  fake: FakeElement;
}

function control(id: string, enabled = true): TestControl {
  const fake = new FakeElement();
  const item: TestControl = {
    id,
    element: fake as unknown as HTMLElement,
    enabled,
    fake,
    isEnabled: () => item.enabled,
  };
  return item;
}

function focusedIds(controls: TestControl[]): string[] {
  return controls
    .filter((item) => item.fake.focused)
    .map((item) => item.id);
}

const baseIds = ['sell-all', 'refine-ingot', 'repair-hull', 'skill-tree', 'undock'];
const boardIds = ['order-side-a', 'order-generated-b'];

describe('dock focus order', () => {
  it('places order board Accept controls before Undock matching DOM order', () => {
    const base: DockFocusItem[] = baseIds.map((id) => ({ id, isEnabled: () => true }));
    const board: DockFocusItem[] = boardIds.map((id) => ({ id, isEnabled: () => true }));
    const ordered = dockFocusOrder(base, board);
    expect(ordered.map((item) => item.id)).toEqual([
      'sell-all',
      'refine-ingot',
      'repair-hull',
      'order-side-a',
      'order-generated-b',
      'skill-tree',
      'undock',
    ]);
    expect(ordered[ordered.length - 1]?.id).toBe(DOCK_DEFAULT_FOCUS_ID);
  });

  it('appends order board controls when there is no Undock control', () => {
    const base: DockFocusItem[] = [{ id: 'sell-all', isEnabled: () => true }];
    const board: DockFocusItem[] = [{ id: 'order-side-a', isEnabled: () => true }];
    expect(dockFocusOrder(base, board).map((item) => item.id)).toEqual([
      'sell-all',
      'order-side-a',
    ]);
  });
});

describe('dock default focus', () => {
  it('defaults to Undock instead of the destructive Sell all control', () => {
    const controls: DockFocusItem[] = baseIds.map((id) => ({
      id,
      isEnabled: () => true,
    }));
    expect(dockDefaultFocusIndex(controls)).toBe(baseIds.indexOf('undock'));
    expect(preferredEnabledIndex(controls, DOCK_DEFAULT_FOCUS_ID)).toBe(
      baseIds.indexOf('undock'),
    );
  });

  it('falls back to the first enabled control when Undock is disabled', () => {
    const controls: DockFocusItem[] = [
      { id: 'sell-all', isEnabled: () => false },
      { id: 'refine-ingot', isEnabled: () => false },
      { id: 'undock', isEnabled: () => false },
      { id: 'order-side-a', isEnabled: () => true },
    ];
    expect(dockDefaultFocusIndex(controls)).toBe(3);
  });

  it('highlights Undock on reset so the first confirm is non-destructive', () => {
    const controls = baseIds.map((id) => control(id));
    const nav = new FocusNav(controls);
    nav.reset(DOCK_DEFAULT_FOCUS_ID);
    expect(focusedIds(controls)).toEqual(['undock']);
    expect(nav.activate()).toBe(true);
    expect((controls[4]?.fake.clicks)).toBe(1);
    expect((controls[0]?.fake.clicks)).toBe(0);
  });
});

describe('dock focus navigation over the order board', () => {
  function navWithBoard(): { controls: TestControl[]; nav: FocusNav } {
    const base = baseIds.map((id) => control(id));
    const board = boardIds.map((id) => control(id));
    const controls = dockFocusOrder(base, board);
    const nav = new FocusNav(controls);
    nav.reset(DOCK_DEFAULT_FOCUS_ID);
    return { controls, nav };
  }

  it('lets Up/Down reach order board Accept controls and confirm clicks them', () => {
    const { controls, nav } = navWithBoard();
    // From Undock, Up lands on the dock Skill tree control, then the last order board control.
    nav.move(-1);
    expect(focusedIds(controls)).toEqual(['skill-tree']);
    nav.move(-1);
    expect(focusedIds(controls)).toEqual(['order-generated-b']);
    nav.move(-1);
    expect(focusedIds(controls)).toEqual(['order-side-a']);
    expect(nav.activate()).toBe(true);
    const accept = controls.find((item) => item.id === 'order-side-a');
    expect((accept?.fake.clicks)).toBe(1);

    // Down from the order board returns to Skill tree, Undock and back through the base controls.
    nav.focus('order-generated-b');
    nav.move(1);
    expect(focusedIds(controls)).toEqual(['skill-tree']);
    nav.move(1);
    expect(focusedIds(controls)).toEqual(['undock']);
    nav.move(1);
    expect(focusedIds(controls)).toEqual(['sell-all']);
  });

  it('skips disabled order board controls and accepted buttons during navigation', () => {
    const base = baseIds.map((id) => control(id));
    const sideAvailable = control('order-side-a', true);
    const sideLocked = control('order-side-b', false);
    const generatedAccepted = control('order-generated-c', false);
    const controls = dockFocusOrder(base, [
      sideAvailable,
      sideLocked,
      generatedAccepted,
    ]);
    const nav = new FocusNav(controls);
    nav.reset(DOCK_DEFAULT_FOCUS_ID);

    nav.move(-1);
    expect(focusedIds(controls)).toEqual(['skill-tree']);
    nav.move(-1);
    expect(focusedIds(controls)).toEqual(['order-side-a']);
    // Disabled locked/accepted buttons are skipped in both directions.
    nav.move(-1);
    expect(focusedIds(controls)).toEqual(['repair-hull']);
    nav.move(1);
    expect(focusedIds(controls)).toEqual(['order-side-a']);
  });

  it('keeps a valid enabled focus when the order board rebuilds after accepting', () => {
    const base = baseIds.map((id) => control(id));
    const firstBoard = [control('order-side-a'), control('order-side-b')];
    const nav = new FocusNav(dockFocusOrder(base, firstBoard));
    nav.reset(DOCK_DEFAULT_FOCUS_ID);
    nav.move(-1);
    nav.move(-1);
    nav.move(-1);
    expect(focusedIds(firstBoard)).toEqual(['order-side-a']);

    // StoryUi rebuilds the board with fresh elements; the same id is still enabled.
    const rebuiltBoard = [control('order-side-a'), control('order-side-b')];
    nav.setControls(dockFocusOrder(base, rebuiltBoard));
    nav.refresh();
    expect(focusedIds(rebuiltBoard)).toEqual(['order-side-a']);

    // Accepting disables the focused button: focus moves to a valid enabled control.
    const accepted = rebuiltBoard[0];
    if (accepted) accepted.enabled = false;
    nav.refresh();
    const focused = focusedIds([...base, ...rebuiltBoard]);
    expect(focused).toHaveLength(1);
    expect(focused[0]).not.toBe('order-side-a');
    const focusedControl = [...base, ...rebuiltBoard].find(
      (item) => item.id === focused[0],
    );
    expect(focusedControl?.isEnabled()).toBe(true);
  });

  it('keeps focus by id across setControls when controls are re-queried each frame', () => {
    const base = baseIds.map((id) => control(id));
    const board = [control('order-side-a')];
    const nav = new FocusNav(dockFocusOrder(base, board));
    nav.focus('order-side-a');

    const requeryBoard = [control('order-side-a')];
    nav.setControls(dockFocusOrder(base, requeryBoard));
    nav.refresh();
    expect(focusedIds(requeryBoard)).toEqual(['order-side-a']);
  });
});
