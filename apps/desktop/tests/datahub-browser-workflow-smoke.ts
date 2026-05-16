import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebContentsView } from 'electron';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import type { TabTemplate } from '@flexcrew/core/types/datahub.js';
import { recoverBrowserRead } from '../src/main/browser/browserRead.js';
import { runBrowserDom } from '../src/main/browser/datahubDocument.js';

const records =
  '<article class="company"><h2>Protected Alpha</h2></article><article class="company"><h2>Protected Beta</h2></article>';
/** Serve deterministic access gates without external login providers or real CAPTCHA automation. */
export function serveWorkflowFixture(request: IncomingMessage, response: ServerResponse): boolean {
  const path = request.url?.split('?')[0];
  const cookie = request.headers.cookie ?? '';
  response.setHeader('Content-Type', 'text/html');
  if (path === '/protected' && !cookie.includes('datahub-login=ok')) {
    response.writeHead(302, { Location: '/login' });
    response.end();
    return true;
  }
  if (path === '/login') {
    response.end(
      '<title>Sign in</title><h1>Sign in</h1><form method="post" action="/sign-in"><label>Email<input type="email" name="email" autocomplete="username"></label><label>Password<input type="password" name="password"></label><button>Sign in</button></form>'
    );
    return true;
  }
  if (path === '/sign-in') {
    response.writeHead(303, {
      'Set-Cookie': 'datahub-login=ok; HttpOnly; SameSite=Lax; Path=/',
      Location: '/protected',
    });
    response.end();
    return true;
  }
  if (path === '/protected') {
    response.end('<title>Protected records</title>' + records);
    return true;
  }
  if (path === '/challenge' && !cookie.includes('datahub-challenge=ok')) {
    response.end(
      '<title>Verify you are human</title><h1>Please verify you are human</h1><form action="/complete-challenge"><button>Human completed verification</button></form>'
    );
    return true;
  }
  if (path === '/complete-challenge') {
    response.writeHead(302, {
      'Set-Cookie': 'datahub-challenge=ok; HttpOnly; SameSite=Lax; Path=/',
      Location: '/challenge',
    });
    response.end();
    return true;
  }
  if (path === '/challenge') {
    response.end('<title>Verified records</title>' + records);
    return true;
  }
  if (path === '/finish-otp') {
    response.writeHead(303, {
      'Set-Cookie': 'datahub-otp=ok; HttpOnly; SameSite=Lax; Path=/',
      Location: '/otp',
    });
    response.end();
    return true;
  }
  if (path === '/otp' && cookie.includes('datahub-otp=ok')) {
    response.end('<title>Signed in</title>' + records);
    return true;
  }
  if (path === '/otp') {
    response.end(
      '<title>Two-factor verification</title><form method="post" action="/finish-otp"><label>Verification code<input autocomplete="one-time-code" name="otp"></label><button>Verify code</button></form>'
    );
    return true;
  }
  if (path === '/public') {
    response.end(
      '<title>Public page</title><nav>Sign in</nav><form><input type="email"><button>Subscribe</button></form><form style="display:none"><input type="password"><button>Sign in</button></form>' +
        records
    );
    return true;
  }
  if (path === '/dynamic') {
    response.end(
      '<title>Dynamic records</title><div id="data"></div><script>setTimeout(()=>document.querySelector("#data").innerHTML=' +
        JSON.stringify(records) +
        ',250)</script>'
    );
    return true;
  }
  return false;
}
/** Wait for observable browser state with a bounded diagnostic deadline. */
async function until(test: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const end = Date.now() + 5000;
  while (!(await test())) {
    if (Date.now() >= end) throw new Error('Timed out waiting for ' + label);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
/** Simulate the human's trusted mouse input, rather than driving a gate with an agent action. */
async function humanSubmit(view: WebContentsView): Promise<void> {
  const rect = await view.webContents.executeJavaScript(
    '(()=>{const button=document.querySelector("form button");button.scrollIntoView({block:"center",inline:"center"});const r=button.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()'
  );
  const zoom = view.webContents.getZoomFactor();
  view.webContents.sendInputEvent({
    type: 'mouseDown',
    x: Math.ceil(rect.x * zoom),
    y: Math.ceil(rect.y * zoom),
    button: 'left',
    clickCount: 1,
  });
  view.webContents.sendInputEvent({
    type: 'mouseUp',
    x: Math.ceil(rect.x * zoom),
    y: Math.ceil(rect.y * zoom),
    button: 'left',
    clickCount: 1,
  });
}
/** Exercise live handoff, safe continuation, cancellation, deadline suspension, and dynamic-page recovery. */
export async function verifyBrowserWorkflows(
  browser: DataHubBrowserService,
  view: WebContentsView,
  url: string
): Promise<void> {
  const priorRun = process.env.FLEXCREW_DATAHUB_RUN_TIMEOUT_MS;
  const priorHandoff = process.env.FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS;
  const template = (path: string): TabTemplate[] => [
    {
      tab: 'protected',
      initSteps: [{ id: 'source', action: 'navigate', value: url + path }],
      perPageSteps: [
        { id: 'names', action: 'data', object_type: 'css', object: '.company h2', key: 'name' },
      ],
    },
  ];
  try {
    // Recover a replaced document only for a read on the same URL; never reuse selectors on another page.
    let currentUrl = 'https://example.test/original';
    let reads = 0;
    const contents = { getURL: () => currentUrl };
    const recovered = await recoverBrowserRead(
      contents,
      () => {},
      async () => {},
      async () => {
        if (++reads === 1) throw new Error('Cannot find context with specified id');
        return ['recovered'];
      }
    );
    assert.deepEqual(recovered, ['recovered']);
    assert.equal(reads, 2);
    await assert.rejects(
      recoverBrowserRead(
        contents,
        () => {},
        async () => {
          currentUrl = 'https://example.test/changed';
        },
        async () => {
          throw new Error('Cannot find context with specified id');
        }
      ),
      (error: any) => error.code === 'PAGE_CHANGED'
    );
    process.env.FLEXCREW_DATAHUB_RUN_TIMEOUT_MS = '1200';
    await browser.control('chat-a', 'record');
    let settled = false;
    const extraction = browser.execute('chat-a', template('/protected'));
    void extraction.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      }
    );
    await until(() => browser.state('chat-a').handoff?.kind === 'login', 'login handoff');
    assert.equal(browser.state('chat-a').execution?.status, 'waiting');
    await assert.rejects(browser.tabAction('chat-a', { action: 'new' }), /sign-in/);
    await assert.rejects(browser.control('chat-a', 'resume'), /still visible/);
    const originalBounds = view.getBounds();
    browser.setBounds('chat-a', { ...originalBounds, height: 20 });
    await assert.rejects(browser.control('chat-a', 'resume'), /still visible/);
    browser.setBounds('chat-a', originalBounds);
    await new Promise((resolve) => setTimeout(resolve, 1400));
    assert.equal(settled, false, 'Time spent signing in must not consume the run budget');
    await view.webContents.executeJavaScript(
      'document.querySelector("input[type=email]").value="person@example.test";document.querySelector("input[type=password]").value="test-password-secret"'
    );
    await humanSubmit(view);
    await until(
      () =>
        view.webContents.getURL().endsWith('/protected') && !view.webContents.isLoadingMainFrame(),
      'completed sign-in'
    );
    assert.equal(browser.state('chat-a').paused, true);
    await browser.control('chat-a', 'resume');
    assert.deepEqual(await extraction, [{ name: 'Protected Alpha' }, { name: 'Protected Beta' }]);
    assert.equal(browser.state('chat-a').execution?.rowCount, 2);
    assert.equal(browser.state('chat-a').handoff, undefined);
    const recording = JSON.stringify(
      (await browser.control('chat-a', 'stop-recording')).recordedTemplates
    );
    assert(
      !recording.includes('test-password-secret') && !recording.includes('person@example.test')
    );

    process.env.FLEXCREW_DATAHUB_RUN_TIMEOUT_MS = '5000';
    const challenge = browser.execute('chat-a', template('/challenge'));
    await until(() => browser.state('chat-a').handoff?.kind === 'captcha', 'CAPTCHA handoff');
    await assert.rejects(browser.control('chat-a', 'resume'), /still visible/);
    await humanSubmit(view);
    await until(
      async () => !(await runBrowserDom(view.webContents, 'access_gate')),
      'completed human verification'
    );
    await browser.control('chat-a', 'resume');
    assert.equal((await challenge).length, 2);

    const otp = browser.command('chat-a', { action: 'navigate', url: url + '/otp' });
    const cancelled = assert.rejects(otp, (error: any) => error.code === 'CANCELLED');
    await until(() => browser.state('chat-a').handoff?.kind === 'login', 'two-factor handoff');
    await browser.control('chat-a', 'cancel-run');
    await cancelled;
    assert.equal(browser.state('chat-a').handoff, undefined);
    await browser.control('chat-a', 'resume');

    process.env.FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS = '100';
    await assert.rejects(
      browser.command('chat-a', { action: 'navigate', url: url + '/otp' }),
      (error: any) => error.code === 'TIMEOUT'
    );
    assert.equal(browser.state('chat-a').execution?.status, 'timed_out');
    delete process.env.FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS;
    await browser.control('chat-a', 'resume');

    await browser.command('chat-a', { action: 'navigate', url: url + '/public' });
    assert.equal(await runBrowserDom(view.webContents, 'access_gate'), null);
    assert.equal((await browser.execute('chat-a', template('/dynamic'))).length, 2);

    const waiting: TabTemplate[] = [
      {
        tab: 'wait',
        initSteps: [{ id: 'long-wait', action: 'wait', wait: 2000 }],
        perPageSteps: [],
      },
    ];
    const active = browser.execute('chat-a', waiting);
    const stopped = assert.rejects(active, (error: any) => error.code === 'CANCELLED');
    await until(() => browser.state('chat-a').execution?.status === 'running', 'active run');
    await browser.control('chat-a', 'cancel-run');
    await stopped;
    assert.equal(browser.state('chat-a').execution?.status, 'cancelled');
    process.env.FLEXCREW_DATAHUB_RUN_TIMEOUT_MS = '100';
    await assert.rejects(
      browser.execute('chat-a', waiting),
      (error: any) => error.code === 'TIMEOUT'
    );
    assert.equal(browser.state('chat-a').execution?.status, 'timed_out');
    console.log(
      'PASS: login/CAPTCHA/2FA handoff, explicit continuation, credential exclusion, suspended deadlines, handoff cancellation/timeouts, dynamic content, run cancellation and deadlines'
    );
  } finally {
    if (priorRun === undefined) delete process.env.FLEXCREW_DATAHUB_RUN_TIMEOUT_MS;
    else process.env.FLEXCREW_DATAHUB_RUN_TIMEOUT_MS = priorRun;
    if (priorHandoff === undefined) delete process.env.FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS;
    else process.env.FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS = priorHandoff;
  }
  await browser.command('chat-a', { action: 'navigate', url });
}
