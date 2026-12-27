import assert from 'node:assert/strict';

/**
 * The `screenshots` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function screenshots(t) {
  const { BrowserWindow, api, captureScale, clickButton, desktopCapturer, evaluate, nativeImage, refused, shot, sleep, step, systemPreferences, waitFor } = t;
  // ---- Screenshot capture into chat -------------------------------------------------------------
  // The real screen is never read in this test (it would also raise the macOS permission prompt):
  // the system capture calls are replaced with fakes that return solid images.
  const fakeImage = (width, height) => nativeImage.createFromBitmap(Buffer.alloc(width * height * 4, 180), { width, height });
  const { screen: electronScreen } = await import('electron');
  const mainDisplay = electronScreen.getDisplayNearestPoint(electronScreen.getCursorScreenPoint());
  let screenAccess = 'denied';
  let captureCalls = 0;
  systemPreferences.getMediaAccessStatus = () => screenAccess;
  desktopCapturer.getSources = async options => {
    captureCalls += 1;
    const size = options.thumbnailSize;
    const all = [
      { id: 'screen:1:0', name: 'Entire screen', display_id: String(mainDisplay.id), thumbnail: fakeImage(size.width, size.height) },
      { id: 'window:42:0', name: 'Fixture window', display_id: '', thumbnail: fakeImage(size.width, size.height) },
      { id: 'window:43:0', name: 'Hidden window', display_id: '', thumbnail: nativeImage.createEmpty() },
    ];
    return all.filter(source => options.types.includes(source.id.split(':')[0]));
  };
  const openScreenshotPicker = async () => {
    await evaluate(`document.querySelector('button[title="Add attachment"]').click()`);
    assert.ok(await clickButton('Take a screenshot'), 'The attachment menu must offer a screenshot');
  };

  // Without the macOS permission the picker explains it and captures nothing.
  await openScreenshotPicker();
  if (process.platform === 'darwin') {
    await waitFor(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes('Open System Settings')`), 'The permission must be explained');
    assert.equal(captureCalls, 0, 'Nothing may be captured without permission');
    assert.equal((await api('captureRegion')).status, 'permission-needed');
    assert.equal((await api('captureSource', 'screen:1:0')).status, 'permission-needed');
    await shot('screenshot-permission');
    await clickButton('Not now');
    screenAccess = 'granted';
    await openScreenshotPicker();
  }
  step('screenshot: without the screen-recording permission the app explains it and captures nothing');

  // With permission: screens and windows are listed (unusable ones left out) and one click attaches.
  await waitFor(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes('Fixture window')`), 'The picker did not list the windows');
  const picker = await evaluate(`document.querySelector('[role="dialog"]').innerText`);
  assert.ok(picker.includes('Select an area') && picker.includes('Entire screen') && !picker.includes('Hidden window'));
  await shot('screenshot-picker');
  await clickButton('Fixture window');
  await waitFor(async () => (await evaluate(`!document.querySelector('[role="dialog"]')`)), 'The picker must close after a capture');
  const beforeSend = (await evaluate('window.agentApi.getState()')).messages.length;
  await waitFor(() => evaluate(`document.body.innerText.includes('Screenshot_20')`), 'The screenshot was not attached to the message box');
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, beforeSend, 'A screenshot must be attached, never sent');
  step('screenshot: choosing a window attaches the picture to the message box without sending');

  // Host validation.
  assert.match(await refused('captureSource', 'file:///etc/passwd'), /Choose a screen or window/);
  assert.match(await refused('captureSource', 42), /Choose a screen or window/);
  assert.equal((await api('captureSource', 'window:999:0')).status, 'failed');

  // Region: the overlay appears, only the overlay's own message counts, and the crop is staged.
  const overlayWindow = () => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'FlexCrew screenshot' && !window.isDestroyed());
  let regionResult = evaluate('window.agentApi.captureRegion()');
  await waitFor(() => !!overlayWindow() && !overlayWindow().webContents.isLoading(), 'The region overlay did not open');
  // The application window cannot answer for the overlay: it has no raw IPC and no call that reports a region
  // (the host also accepts the region only from the overlay that is open, see captureHost).
  assert.equal(
    await evaluate(`typeof window.electron === 'undefined' && typeof window.require === 'undefined' && typeof window.ipcRenderer === 'undefined' && typeof window.captureOverlay === 'undefined' && !Object.keys(window.agentApi).some(key => /region(Done|Cancel)/i.test(key))`),
    true,
    'The application window must have no way to report a region for the overlay',
  );
  await sleep(150);
  assert.ok(overlayWindow(), 'Only the overlay may report a region');
  assert.equal(await overlayWindow().webContents.executeJavaScript(`typeof window.captureOverlay.done === 'function' && typeof window.require === 'undefined' && typeof window.agentApi === 'undefined'`), true, 'The overlay must expose only its two messages');
  // Not awaited: the overlay is destroyed while this call is in flight, so it never settles.
  const inOverlay = code => { void overlayWindow().webContents.executeJavaScript(code).catch(() => {}); };
  // A real drag on the overlay page (mouse down, move, up) reports the area through its own preload.
  const drag = overlayWindow().webContents;
  drag.sendInputEvent({ type: 'mouseDown', x: 20, y: 30, button: 'left', clickCount: 1 });
  drag.sendInputEvent({ type: 'mouseMove', x: 120, y: 80, button: 'left' });
  drag.sendInputEvent({ type: 'mouseMove', x: 220, y: 130, button: 'left' });
  drag.sendInputEvent({ type: 'mouseUp', x: 220, y: 130, button: 'left', clickCount: 1 });
  const region = await regionResult;
  assert.equal(region.status, 'captured');
  assert.match(region.attachments[0].name, /^Screenshot_\d{4}-\d{2}-\d{2}_at_/);
  assert.equal(overlayWindow(), undefined, 'The overlay must close after a selection');
  const cropped = nativeImage.createFromDataURL((await api('readAttachmentPreview', region.attachments[0].storedPath)).dataUrl).getSize();
  const scale = captureScale(mainDisplay);
  assert.ok(Math.abs(cropped.width - 200 * scale) <= 2 && Math.abs(cropped.height - 100 * scale) <= 2, `The crop must match the dragged area (got ${cropped.width}x${cropped.height})`);

  // Esc, a stray click and a closed overlay all cancel without capturing.
  for (const cancel of [() => inOverlay('window.captureOverlay.cancel()'), () => inOverlay('window.captureOverlay.done({ x: 5, y: 5, width: 2, height: 2 })'), w => w.close()]) {
    regionResult = evaluate('window.agentApi.captureRegion()');
    await waitFor(() => !!overlayWindow() && !overlayWindow().webContents.isLoading(), 'The region overlay did not open');
    const calls = captureCalls;
    cancel(overlayWindow());
    assert.equal((await regionResult).status, 'cancelled');
    assert.equal(captureCalls, calls, 'A cancelled selection must not read the screen');
  }
  step('screenshot: a dragged area is cropped and attached; Esc, a click or closing the overlay cancels');
  // Later groups switch chats and submit the composer; this staged file belongs only to this chat.
  await evaluate(`document.querySelector('button[title="Remove attachment"]').click()`);
  await waitFor(() => evaluate(`!document.querySelector('button[title="Remove attachment"]')`), 'The screenshot attachment was not removed');
}
