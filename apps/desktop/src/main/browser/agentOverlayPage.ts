/**
 * The page drawn above a chat's browser page while the agent has control: the agent's cursor with its
 * label, and a prompt when the user presses the page. It is static, loads nothing and talks only
 * through `window.agentOverlay` (the overlay preload). Colours are fixed because it sits on top of
 * websites, not inside the themed app.
 */
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; cursor: default; user-select: none; font: 500 12px/1 -apple-system, 'Segoe UI', sans-serif; }
  #cursor { position: fixed; left: 0; top: 0; opacity: 0; pointer-events: none; transition: opacity 160ms; will-change: transform; }
  #cursor.on { opacity: 1; }
  #cursor svg { display: block; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.45)); }
  #label { position: absolute; top: 20px; left: 16px; padding: 6px 10px; border-radius: 9px; background: #4f46e5; color: #fff; white-space: nowrap; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); opacity: 0; transition: opacity 200ms; }
  #label.on { opacity: 1; }
  #cursor.left #label { left: auto; right: 6px; }
  #cursor.up #label { top: auto; bottom: 26px; }
  #prompt { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); display: none; align-items: center; gap: 12px; max-width: calc(100% - 24px); box-sizing: border-box; padding: 8px 8px 8px 14px; border-radius: 12px; background: #18181b; color: #fafafa; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.45); }
  #prompt.on { display: flex; }
  #take { flex-shrink: 0; border: 0; border-radius: 8px; padding: 8px 12px; background: #4f46e5; color: #fff; font: inherit; cursor: pointer; }
  #take:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
</style>
</head>
<body>
<div id="cursor" aria-hidden="true">
  <svg width="22" height="24" viewBox="0 0 22 24"><path d="M2 2l17 8.2-7.4 2.3-3.6 7.3z" fill="#4f46e5" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>
  <div id="label"></div>
</div>
<div id="prompt" role="status"><span>The agent is using this page.</span><button id="take" type="button">Take control</button></div>
<script>
  const cursor = document.getElementById('cursor');
  const label = document.getElementById('label');
  const prompt = document.getElementById('prompt');
  let hideLabel = 0, hidePrompt = 0;
  window.agentOverlay.onStep((step) => {
    if (step.point) {
      cursor.style.transition = 'opacity 160ms, transform ' + (step.travelMs || 0) + 'ms cubic-bezier(0.22, 0.8, 0.3, 1)';
      cursor.style.transform = 'translate(' + (step.point.x - 2) + 'px,' + (step.point.y - 2) + 'px)';
      cursor.classList.toggle('left', step.point.x > innerWidth - 150);
      cursor.classList.toggle('up', step.point.y > innerHeight - 60);
      cursor.classList.add('on');
    }
    clearTimeout(hideLabel);
    if (step.label) { label.textContent = step.label; label.classList.add('on'); }
    else hideLabel = setTimeout(() => label.classList.remove('on'), 900);
  });
  addEventListener('pointerdown', (event) => {
    if (event.target.id === 'take') return;
    prompt.classList.add('on');
    clearTimeout(hidePrompt);
    hidePrompt = setTimeout(() => prompt.classList.remove('on'), 5000);
  });
  addEventListener('contextmenu', (event) => event.preventDefault());
  document.getElementById('take').addEventListener('click', () => { prompt.classList.remove('on'); window.agentOverlay.takeControl(); });
</script>
</body>
</html>`;

export const AGENT_OVERLAY_URL = `data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`;
