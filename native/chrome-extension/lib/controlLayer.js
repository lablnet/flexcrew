/**
 * The layer drawn in the agent's tab. Injected with chrome.scripting, so this one function must stay
 * self-contained: it cannot use anything from its module. It runs in the extension's isolated world,
 * where the page's scripts cannot reach it, and draws in a closed shadow root beside <body>, so it is in
 * neither the page's text nor the agent's snapshots.
 */
export function controlLayer(portName, command) {
  const KEY = '__flexcrewControlLayer';
  /** Everything a user can do to a page. Moving the mouse is left alone. */
  const INPUT = [
    'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel',
    'touchstart', 'touchmove', 'touchend', 'keydown', 'keypress', 'keyup', 'beforeinput', 'paste', 'cut', 'dragstart', 'drop',
  ];

  function create() {
    const root = document.documentElement;
    if (!root) return undefined;
    const host = document.createElement('flexcrew-control');
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host { all: initial !important; position: fixed !important; inset: 0 !important; width: auto !important; height: auto !important; margin: 0 !important; padding: 0 !important; border: 0 !important; background: transparent !important; overflow: visible !important; z-index: 2147483647 !important; pointer-events: none !important; }
      :host([data-hidden]) { visibility: hidden !important; }
      #shield { position: fixed; inset: 0; display: none; cursor: default; touch-action: none; }
      [data-owner=agent] #shield { display: block; pointer-events: auto; }
      #cursor { position: fixed; left: 0; top: 0; opacity: 0; transition: opacity 160ms; }
      #cursor.on { opacity: 1; }
      [data-owner=user] #cursor { display: none; }
      svg { display: block; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, .45)); }
      #label { position: absolute; top: 20px; left: 16px; padding: 6px 10px; border-radius: 9px; background: #4f46e5; color: #fff; white-space: nowrap; box-shadow: 0 2px 8px rgba(0, 0, 0, .3); opacity: 0; transition: opacity 160ms; }
      #label.on { opacity: 1; }
      #cursor.left #label { left: auto; right: 6px; }
      #cursor.up #label { top: auto; bottom: 26px; }
      #layer { font: 500 12px/1 -apple-system, 'Segoe UI', sans-serif; }
      #bar { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; box-sizing: border-box; max-width: calc(100% - 24px); padding: 8px 8px 8px 14px; border-radius: 12px; background: #18181b; color: #fff; box-shadow: 0 4px 20px rgba(0, 0, 0, .4); pointer-events: auto; }
      button { flex-shrink: 0; border: 0; border-radius: 8px; padding: 8px 12px; background: #4f46e5; color: #fff; font: inherit; cursor: pointer; }
      button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
      @media (prefers-reduced-motion: reduce) { #cursor, #label { transition: none !important; } }
    `);
    shadow.adoptedStyleSheets = [sheet];
    const element = (tag, id, parent) => {
      const made = document.createElement(tag);
      if (id) made.id = id;
      parent.append(made);
      return made;
    };
    const layer = element('div', 'layer', shadow);
    element('div', 'shield', layer);
    const cursor = element('div', 'cursor', layer);
    cursor.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [name, value] of Object.entries({ width: '22', height: '24', viewBox: '0 0 22 24' })) svg.setAttribute(name, value);
    for (const [name, value] of Object.entries({ d: 'M2 2l17 8.2-7.4 2.3-3.6 7.3z', fill: '#4f46e5', stroke: '#fff', 'stroke-width': '1.8', 'stroke-linejoin': 'round' })) path.setAttribute(name, value);
    svg.append(path);
    cursor.append(svg);
    const label = element('div', 'label', cursor);
    const bar = element('div', 'bar', layer);
    bar.setAttribute('role', 'status');
    const text = element('span', '', bar);
    const button = element('button', '', bar);
    button.type = 'button';

    let owner = 'none';
    let position = null;
    let hideLabel = 0;
    const port = chrome.runtime.connect({ name: portName });

    /** Keys that press the layer's button. */
    const isButtonKey = (event) => event.type.startsWith('key') && (event.key === 'Enter' || event.key === ' ');
    const block = (event) => {
      // Scripts' own events are the agent's.
      if (!event.isTrusted) return;
      // The layer's own button stays usable. Everything else over the shield, such as scrolling, is kept out.
      if (event.target === host && (isButtonKey(event) || /^(pointer|mouse|click|touchstart|touchend)/.test(event.type))) return;
      event.stopImmediatePropagation();
      // Browser shortcuts (address bar, reload, close tab) are the user's; the page just does not hear of them.
      if (event.type === 'keydown' && (event.metaKey || event.ctrlKey || /^F\d+$/.test(event.key))) return;
      event.preventDefault();
      if (event.type === 'keydown' && event.key === 'Tab') button.focus();
    };
    const setBlocking = (on) => {
      for (const type of INPUT) {
        if (on) window.addEventListener(type, block, { capture: true, passive: false });
        else window.removeEventListener(type, block, { capture: true });
      }
    };
    const remove = () => {
      setBlocking(false);
      clearTimeout(hideLabel);
      host.remove();
      delete globalThis[KEY];
      port.disconnect();
    };
    port.onDisconnect.addListener(remove);
    button.addEventListener('click', (event) => {
      if (event.isTrusted) port.postMessage({ request: owner === 'agent' ? 'take' : 'give-back' });
    });

    /** Above the page's own dialogs and full-screen layers too, where the browser can do that. */
    const raise = () => {
      if (!host.isConnected) root.append(host);
      try {
        host.popover = 'manual';
        if (host.matches(':popover-open')) host.hidePopover();
        host.showPopover();
      } catch {
        // The z-index has to do.
      }
    };
    const move = (point) => {
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const distance = position ? Math.hypot(point.x - position.x, point.y - position.y) : 0;
      const travel = reduced || distance < 2 ? 0 : Math.round(Math.min(260, 120 + distance / 5));
      cursor.style.transition = `opacity 160ms, transform ${travel}ms cubic-bezier(.22, .8, .3, 1)`;
      cursor.style.transform = `translate(${point.x - 2}px, ${point.y - 2}px)`;
      cursor.classList.toggle('left', point.x > innerWidth - 150);
      cursor.classList.toggle('up', point.y > innerHeight - 60);
      cursor.classList.add('on');
      position = point;
      return travel;
    };
    const say = (words) => {
      if (!position) move({ x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2) });
      clearTimeout(hideLabel);
      label.textContent = words;
      label.classList.add('on');
      hideLabel = setTimeout(() => label.classList.remove('on'), 1500);
    };

    return {
      owner(next) {
        if (next === 'none') return remove();
        if (next !== owner) {
          owner = next;
          layer.dataset.owner = next;
          text.textContent = next === 'agent' ? 'The FlexCrew agent is using this tab.' : 'You have control. The agent is waiting.';
          button.textContent = next === 'agent' ? 'Take control' : 'Give back control';
          setBlocking(next === 'agent');
          // Typing must not go on in a field, or in a frame this layer's listeners do not see.
          if (next === 'agent' && document.activeElement !== document.body) document.activeElement?.blur?.();
        }
        raise();
      },
      label: ({ text: words }) => say(words),
      point({ selector, text: words }) {
        const target = document.querySelector(selector);
        if (!target) return 0;
        target.scrollIntoView({ block: 'center', behavior: 'instant' });
        const box = target.getBoundingClientRect();
        const travel = move({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
        say(words);
        return travel;
      },
      async visible({ visible }) {
        host.toggleAttribute('data-hidden', !visible);
        // The picture is of what was last painted. A tab that is not painting must not hold this up.
        await new Promise((resolve) => {
          setTimeout(resolve, 200);
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        });
      },
    };
  }

  if (!globalThis[KEY]) {
    if (command.type !== 'owner' || command.owner === 'none') return undefined;
    globalThis[KEY] = create();
  }
  const layer = globalThis[KEY];
  if (!layer) return undefined;
  return command.type === 'owner' ? layer.owner(command.owner) : layer[command.type](command);
}
