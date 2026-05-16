import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createMarketingServer} from '../scripts.mjs';
const require=createRequire(new URL('../../desktop/package.json',import.meta.url));
const server=createMarketingServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const output=await mkdtemp(path.join(tmpdir(),'flexcrew-marketing-ui-'));
const env={...process.env,MARKETING_TEST_URL:`http://127.0.0.1:${server.address().port}`,MARKETING_TEST_OUTPUT:output};
delete env.ELECTRON_RUN_AS_NODE;
try {
  const child=spawn(require('electron'),[fileURLToPath(new URL('./browser-smoke.cjs',import.meta.url))],{env,stdio:'inherit'});
  const timer=setTimeout(()=>child.kill(),45000);
  try {await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code===0?resolve():reject(new Error('Marketing browser tests exited '+code)));});}
  finally {clearTimeout(timer);}
} finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
