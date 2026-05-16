import type { createPickerTargets } from './pickerTargets.js';
import type { DomArguments } from './types.js';

/** Highlight browser content without changing its styles, focus, or click behavior. */
export function createDomPicker(targets: ReturnType<typeof createPickerTargets>) {
  let active = false;
  let selected: Element | null = null;
  let selection: ReturnType<typeof targets.describe> | undefined;
  let overlay: HTMLElement | undefined;
  /** Remove picker UI independently of the remote document's application state. */
  function stop(): void {
    active = false;
    overlay?.remove();
    overlay = undefined;
  }
  /** Outline only the hovered element; pointer events continue through the decorative overlay. */
  function hover(event: PointerEvent): void {
    if (!active || !event.isTrusted || !(event.target instanceof Element)) return;
    if (!overlay?.isConnected) {
      overlay = document.createElement('datahub-picker-overlay');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.style.cssText =
        'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #34d399;background:rgba(52,211,153,.12);box-sizing:border-box;';
      document.documentElement.append(overlay);
    }
    const rect = (event.target.closest('a') ?? event.target).getBoundingClientRect();
    Object.assign(overlay.style, {
      left: rect.left + 'px',
      top: rect.top + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
    });
  }
  addEventListener('pointermove', hover, true);
  /** Dispatch only fixed selection operations; native mouse interception prevents page actions. */
  function run(action: string, argument: DomArguments = {}) {
    if (action === 'picker_start') {
      selected = null;
      selection = undefined;
      active = true;
      return;
    }
    if (action === 'picker_stop') {
      stop();
      return;
    }
    if (action === 'picker_verify') {
      if (
        !selected?.isConnected ||
        !selection ||
        document.querySelector(selection.selector) !== selected
      )
        throw new Error('Selection changed or disappeared. Pick the element again.');
      return targets.describe(selected);
    }
    if (action !== 'picker_pick' || !active)
      throw new Error('Start field selection before choosing an element.');
    const x = argument.x,
      y = argument.y;
    if (
      x === undefined ||
      y === undefined ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      y < 0 ||
      x >= innerWidth ||
      y >= innerHeight
    )
      throw new Error('Choose an element inside the visible page.');
    const target = document.elementFromPoint(x, y);
    if (!target) throw new Error('No selectable content at this position.');
    selection = targets.describe(target);
    selected = target.closest('a') ?? target;
    stop();
    return selection;
  }
  return { run };
}
