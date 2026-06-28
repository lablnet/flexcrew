const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const tabCount = document.getElementById('tab-count');
const groupCount = document.getElementById('group-count');
const errorText = document.getElementById('error-text');
const reconnectBtn = document.getElementById('reconnect-btn');

function render(state) {
  const connected = Boolean(state?.connected);
  statusDot.classList.toggle('connected', connected);
  statusText.textContent = connected ? 'Connected to FlexCrew Desktop' : 'Disconnected';
  tabCount.textContent = String(state?.tabCount ?? 0);
  groupCount.textContent = String(state?.groupedCount ?? 0);
  if (state?.lastError && !connected) {
    errorText.hidden = false;
    errorText.textContent = state.lastError;
  } else {
    errorText.hidden = true;
  }
}

function refresh() {
  chrome.runtime.sendMessage({ type: 'get_status' }, (response) => {
    if (chrome.runtime.lastError) {
      render({ connected: false, lastError: chrome.runtime.lastError.message });
      return;
    }
    render(response);
  });
}

reconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'reconnect' }, () => {
    setTimeout(refresh, 500);
  });
});

refresh();
