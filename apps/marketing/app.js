const menu = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
function closeMenu() {
  navigation.classList.remove('open');
  menu.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-label', 'Open navigation');
}
menu.addEventListener('click', () => {
  const open = navigation.classList.toggle('open');
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});
navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => { if (event.key === 'Escape' && navigation.classList.contains('open')) { closeMenu(); menu.focus(); } });
window.matchMedia('(min-width: 761px)').addEventListener('change', closeMenu);

// Drop real screenshots into assets/screenshots; missing files retain the placeholder.
const modes = {
  build: { title: 'From “what if”\nto “it works.”', description: 'Give your agent a goal and the context to get there. Read files, search the project, edit code, and run commands with approvals along the way.', features: ['Streaming responses and live tool activity', 'Reviewable plans and permission prompts', 'Specialist subagents for focused tasks'] },
  cowork: { title: 'A little space.\nA lot of possibility.', description: 'Keep deliverables and project work in dedicated, isolated workspaces. Set up recurring tasks and return to their run output when you need it.', features: ['Isolated project workspaces', 'Recurring background schedules', 'Run history and output logs'] },
  code: { title: 'Get closer\nto your code.', description: 'Explore workspace files and keep track of what comes next. Bring the project into view while your agent works through the details.', features: ['Workspace file explorer', 'Project todos in one place', 'Shared agent tools and session context'] },
  design: { title: 'Give your ideas\na visual language.', description: 'Explore an interactive vector canvas alongside your coding workflow. Work with artboards and layers, apply agent patches, and export your designs.', features: ['Interactive visual design canvas', 'Layer trees and artboards', 'Design exports including SVG'] },
  diagram: { title: 'Code to system\ndiagrams, live.', description: 'Inspect real repositories with the Diagram Agent to build multi-page Mermaid workbooks. Edit syntax in Monaco, toggle Rough.js sketch styling, and export full-bounds deliverables.', features: ['12 Mermaid diagram families & Monaco validation', 'Multi-page workbooks with 50-snapshot history', 'Full-bounds PNG, SVG, PDF & MMD exports'] }
};
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectMode(tab) {
  const name = tab.dataset.mode;
  const mode = modes[name];
  tabs.forEach(item => { item.setAttribute('aria-selected', String(item === tab)); item.tabIndex = item === tab ? 0 : -1; });
  document.querySelector('#mode-panel').setAttribute('aria-labelledby', tab.id);
  document.querySelector('#mode-label').textContent = `THE ${name.toUpperCase()} WORKSPACE`;
  const title = document.querySelector('#mode-title');
  title.replaceChildren();
  mode.title.split('\n').forEach((line, index) => { if (index) title.append(document.createElement('br')); title.append(document.createTextNode(line)); });
  document.querySelector('#mode-description').textContent = mode.description;
  document.querySelector('#mode-features').replaceChildren(...mode.features.map(feature => { const li = document.createElement('li'); li.textContent = feature; return li; }));
  document.querySelector('#shot-name').textContent = `${name.toUpperCase()} / DESKTOP`;
  const shot = document.querySelector('.real-screenshot');
  const empty = document.querySelector('.screenshot-empty');
  shot.hidden = true; empty.hidden = false;
  shot.onload = () => { shot.hidden = false; empty.hidden = true; };
  shot.onerror = () => { shot.hidden = true; empty.hidden = false; };
  shot.alt = `FlexCrew ${name} workspace`;
  shot.src = `assets/screenshots/${name}.png`;
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectMode(tab));
  tab.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next !== undefined) { event.preventDefault(); tabs[next].focus(); selectMode(tabs[next]); }
  });
});
selectMode(tabs[0]);
document.querySelector('.copy-button').addEventListener('click', async () => {
  const status = document.querySelector('.copy-status');
  try {
    await navigator.clipboard.writeText(document.querySelector('#install-code').textContent);
    status.textContent = 'Copied. Paste into your terminal to get started.';
  } catch {
    const range = document.createRange(); range.selectNodeContents(document.querySelector('#install-code'));
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    status.textContent = 'Commands selected. Use your system copy shortcut.';
  }
});
