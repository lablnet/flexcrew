/**
 * Page-level actions run inside an already approved agent tab (see
 * requireApprovedAgentTab). Each function injects a self-contained script; the
 * injected functions cannot reference anything from this module.
 */

import { withoutLayer } from './control.js';

/** Build the element selector for click/fill; snapshot refs look like `e12`. */
export function refSelector(req) {
  if (req.ref) {
    if (!/^e\d{1,5}$/.test(req.ref)) throw new Error(`Invalid element ref: ${req.ref}`);
    return `[data-flexcrew-ref="${req.ref}"]`;
  }
  return req.selector;
}

export async function screenshot(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  const dataUrl = await withoutLayer(tab.id, () => chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }));
  return {
    kind: 'screenshot',
    screenshot_id: `chrome_${Date.now()}`,
    mimeType: 'image/png',
    dataUrl,
    url: tab.url || '',
    title: tab.title || '',
  };
}

export async function snapshot(tab) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const interactive = [...document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="link"]')]
        .slice(0, 120)
        .map((el, idx) => {
          const rect = el.getBoundingClientRect();
          const ref = `e${idx + 1}`;
          el.setAttribute('data-flexcrew-ref', ref);
          return {
            ref,
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute('role') || undefined,
            ...(el instanceof HTMLSelectElement && {
              action: 'fill',
              selectedLabels: Array.from(el.selectedOptions).slice(0, 30).map((option) => option.label.slice(0, 200)),
              optionLabels: Array.from(el.options).slice(0, 30).map((option) => option.label.slice(0, 200)),
            }),
            text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().slice(0, 120),
            visible: rect.width > 0 && rect.height > 0,
          };
        });
      // The page's own headings, in order, so the model can tell the main heading from the tab title.
      // The desktop's built-in browser returns the same list (`dom/actions.ts`).
      const headings = [...document.querySelectorAll('h1,h2,h3')]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
        .slice(0, 40)
        .map((el) => ({ level: Number(el.tagName.slice(1)), text: (el.innerText || el.textContent || '').trim().slice(0, 200) }))
        .filter((heading) => heading.text);
      return {
        url: location.href,
        title: document.title,
        headings,
        text: (document.body?.innerText || '').slice(0, 12000),
        elements: interactive,
      };
    },
  });
  return result?.result ?? {};
}

export async function click(tab, req) {
  const selector = refSelector(req);
  if (!selector) throw new Error('selector or ref is required.');
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [selector],
    func: (sel) => {
      const el = document.querySelector(sel);
      if (!el) return { clicked: false, error: `Element not found: ${sel}` };
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.click();
      return { clicked: true };
    },
  });
  if (!result?.result?.clicked) throw new Error(result?.result?.error || 'Click failed.');
  return result.result;
}

export async function fill(tab, req) {
  const selector = refSelector(req);
  if (!selector) throw new Error('selector or ref is required.');
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [selector, req.value ?? ''],
    func: (sel, val) => {
      const el = document.querySelector(sel);
      if (!el) return { filled: false, error: `Element not found: ${sel}` };
      let optionIndex;
      if (el instanceof HTMLSelectElement) {
        const options = Array.from(el.options);
        const label = val.trim().toLowerCase();
        const match = options.find((option) => option.value === val) ??
          options.find((option) => option.label.trim() === val.trim()) ??
          options.find((option) => option.label.trim().toLowerCase() === label) ??
          options.find((option) => label && option.label.toLowerCase().includes(label));
        if (el.matches(':disabled') || !match || match.matches(':disabled')) {
          return { filled: false, error: 'No enabled option matches the requested choice.' };
        }
        optionIndex = match.index;
      }
      el.focus();
      if ('value' in el) {
        if (optionIndex !== undefined) el.selectedIndex = optionIndex;
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (el.isContentEditable) {
        el.textContent = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return { filled: true };
    },
  });
  if (!result?.result?.filled) throw new Error(result?.result?.error || 'Fill failed.');
  return result.result;
}

export async function scroll(tab, req) {
  const pixels = typeof req.pixels === 'number' ? req.pixels : 600;
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [pixels],
    func: (dy) => window.scrollBy(0, dy),
  });
  return { scrolled: pixels };
}
