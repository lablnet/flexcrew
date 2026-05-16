import assert from 'node:assert/strict';
import type { WebContentsView } from 'electron';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import type { BrowserCommand, DataHubScreenshot } from '@flexcrew/core/types/datahubBrowser.js';

/** Local canvas/editor fixture that observes real trusted Chromium input. */
export const inputFixture = `<!doctype html><title>Native input fixture</title>
<style>body{margin:0}canvas{position:absolute;left:20px;top:40px;background:lightblue}
input{position:absolute;left:20px;top:180px;width:200px}
#scroller{position:absolute;left:20px;top:250px;width:250px;height:100px;overflow:auto}</style>
<canvas id="canvas" width="250" height="100"></canvas><input id="edit" value="original">
<div id="scroller"><div style="height:1500px">Scrollable</div></div><script>
const canvas=document.querySelector('#canvas');
for(const name of ['pointerdown','pointermove','pointerup']) canvas.addEventListener(name,e=>{
 canvas.dataset[name]=JSON.stringify({x:e.clientX,y:e.clientY,trusted:e.isTrusted,buttons:e.buttons});
 if(name==='pointerdown') canvas.setPointerCapture(e.pointerId);
});
document.querySelector('#edit').addEventListener('keydown',e=>{
 document.querySelector('#edit').dataset.key=JSON.stringify({key:e.key,meta:e.metaKey,ctrl:e.ctrlKey,trusted:e.isTrusted});
});</script>`;

/** Verify coordinate scaling, native interactions, stale captures, and mid-drag manual takeover. */
export async function verifyBrowserInput(
  browser: DataHubBrowserService,
  view: WebContentsView,
  url: string
): Promise<void> {
  const wc = view.webContents;
  await browser.command('chat-a', { action: 'navigate', url: url + '/input' });
  wc.setZoomFactor(1.25);
  /** Map fixture CSS positions into the captured image, including zoom and resizing. */
  const mouse = async (
    action: BrowserCommand['action'],
    x: number,
    y: number,
    extra: Partial<BrowserCommand> = {}
  ) => {
    const shot = (await browser.command('chat-a', { action: 'screenshot' })) as DataHubScreenshot;
    return browser.command('chat-a', {
      action,
      screenshot_id: shot.screenshot_id,
      x: (x * shot.width) / shot.viewportWidth,
      y: (y * shot.height) / shot.viewportHeight,
      ...extra,
    });
  };
  /** Inspect observed events inside this controlled test page. */
  const event = async (name: string) =>
    JSON.parse(await wc.executeJavaScript(`canvas.dataset.${name}`));
  try {
    await mouse('mouse_move', 30, 50);
    await mouse('mouse_move', 45, 65);
    assert.equal((await event('pointermove')).trusted, true);
    const shot = (await browser.command('chat-a', { action: 'screenshot' })) as DataHubScreenshot;
    await browser.command('chat-a', {
      action: 'mouse_click',
      screenshot_id: shot.screenshot_id,
      x: (45 * shot.width) / shot.viewportWidth,
      y: (65 * shot.height) / shot.viewportHeight,
    });
    assert(Math.abs((await event('pointerdown')).x - 45) <= 1);
    assert.equal(
      browser.state('chat-a').paused,
      false,
      'Own trusted input must not pause automation'
    );
    await assert.rejects(
      browser.command('chat-a', {
        action: 'mouse_click',
        screenshot_id: shot.screenshot_id,
        x: 1,
        y: 1,
      }),
      /fresh screenshot/
    );
    const dragShot = (await browser.command('chat-a', {
      action: 'screenshot',
    })) as DataHubScreenshot;
    await browser.command('chat-a', {
      action: 'mouse_drag',
      screenshot_id: dragShot.screenshot_id,
      x: (45 * dragShot.width) / dragShot.viewportWidth,
      y: (65 * dragShot.height) / dragShot.viewportHeight,
      end_x: (190 * dragShot.width) / dragShot.viewportWidth,
      end_y: (105 * dragShot.height) / dragShot.viewportHeight,
    });
    assert(Math.abs((await event('pointerup')).x - 190) <= 1);
    assert.equal((await event('pointerup')).buttons, 0);
    await mouse('mouse_click', 55, 190);
    await browser.command('chat-a', {
      action: 'press_key',
      key: 'a',
      modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'],
    });
    const key = JSON.parse(
      await wc.executeJavaScript('document.querySelector("#edit").dataset.key')
    );
    assert.equal(key.trusted, true);
    assert(key.ctrl || key.meta);
    await browser.command('chat-a', { action: 'type_text', value: 'Native text ✓' });
    assert.equal(
      await wc.executeJavaScript('document.querySelector("#edit").value'),
      'Native text ✓'
    );
    await browser.command('chat-a', { action: 'press_key', key: 'Tab' });
    await assert.rejects(
      browser.command('chat-a', { action: 'type_text', value: 'no focus' }),
      /editable field/
    );
    await mouse('mouse_scroll', 70, 280, { pixels: 150 });
    assert((await wc.executeJavaScript('document.querySelector("#scroller").scrollTop')) > 0);
    const boundsShot = (await browser.command('chat-a', {
      action: 'screenshot',
    })) as DataHubScreenshot;
    await assert.rejects(
      browser.command('chat-a', {
        action: 'mouse_click',
        screenshot_id: boundsShot.screenshot_id,
        x: boundsShot.width,
        y: 0,
      }),
      /inside the screenshot/
    );
    const stale = (await browser.command('chat-a', { action: 'screenshot' })) as DataHubScreenshot;
    wc.setZoomFactor(1);
    await assert.rejects(
      browser.command('chat-a', {
        action: 'mouse_click',
        screenshot_id: stale.screenshot_id,
        x: 10,
        y: 10,
      }),
      /changed since capture/
    );
    await assert.rejects(
      browser.command('chat-a', { action: 'press_key', key: 'UnrecognizedKey' }),
      /Unsupported key/
    );
    const interruptedShot = (await browser.command('chat-a', {
      action: 'screenshot',
    })) as DataHubScreenshot;
    const drag = browser.command('chat-a', {
      action: 'mouse_drag',
      screenshot_id: interruptedShot.screenshot_id,
      x: 45,
      y: 65,
      end_x: 200,
      end_y: 100,
      milliseconds: 1500,
    });
    const rejection = assert.rejects(drag, /paused|interrupted/);
    setTimeout(() => {
      wc.sendInputEvent({ type: 'mouseDown', x: 300, y: 200, button: 'left', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x: 300, y: 200, button: 'left', clickCount: 1 });
    }, 200);
    await rejection;
    assert.equal(browser.state('chat-a').pauseReason, 'manual');
    await browser.control('chat-a', 'resume');
    await mouse('mouse_move', 60, 70);
    assert.equal((await event('pointermove')).buttons, 0);
    // Stop must also release the button; it must not complete the drag at its destination.
    const stopShot = (await browser.command('chat-a', {
      action: 'screenshot',
    })) as DataHubScreenshot;
    const controller = new AbortController();
    const stopped = browser.command(
      'chat-a',
      {
        action: 'mouse_drag',
        screenshot_id: stopShot.screenshot_id,
        x: 45,
        y: 65,
        end_x: 200,
        end_y: 100,
        milliseconds: 1500,
      },
      controller.signal
    );
    const stoppedResult = assert.rejects(stopped, /stopped|interrupted|paused/);
    setTimeout(() => controller.abort(), 200);
    await stoppedResult;
    assert.equal(browser.state('chat-a').pauseReason, 'interrupted');
    await browser.control('chat-a', 'resume');
    await mouse('mouse_move', 65, 75);
    assert.equal((await event('pointermove')).buttons, 0);
  } finally {
    wc.setZoomFactor(1);
  }
  await browser.command('chat-a', { action: 'navigate', url });
}
