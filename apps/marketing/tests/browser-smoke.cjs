const {app,BrowserWindow,session}=require('electron');
const assert=require('node:assert/strict');
const {writeFileSync}=require('node:fs');
const path=require('node:path');
/** Wait for a page/DOM condition with a bounded failure message. */
async function until(check,label) {const end=Date.now()+6000;while(!await check()){if(Date.now()>end) throw new Error('Timed out: '+label);await new Promise(resolve=>setTimeout(resolve,30));}}
(async()=>{
  let window;
  try {
    await app.whenReady();
    session.defaultSession.webRequest.onBeforeRequest({urls:['https://*/*']},(_details,done)=>done({cancel:true}));
    window=new BrowserWindow({width:1440,height:1050,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    await window.loadURL(process.env.MARKETING_TEST_URL+'/features/');
    await until(async()=>await window.webContents.executeJavaScript('!document.querySelector("astro-island[ssr]")'),'directory hydration');
    assert.equal(await window.webContents.executeJavaScript('document.querySelectorAll("[data-feature-card]").length'),26);
    assert.equal(await window.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth'),true);
    await window.webContents.executeJavaScript(`(()=>{const input=document.querySelector('[aria-label="Search features"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'verified extraction');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(async()=>await window.webContents.executeJavaScript('document.querySelectorAll("[data-feature-card]").length===1'),'React search');
    await window.webContents.executeJavaScript(`document.querySelector('[data-feature-card]:not([hidden])').click()`);
    await until(()=>window.webContents.getURL().endsWith('/features/datahub/'),'detail navigation');
    await until(async()=>await window.webContents.executeJavaScript('document.readyState==="complete"'),'detail ready');
    assert.match(await window.webContents.executeJavaScript('document.querySelector("h1").textContent'),/DataHub/);
    assert.equal(await window.webContents.executeJavaScript('document.querySelectorAll("img[data-screenshot]").length'),7);
    const closingGap = 'document.querySelector(".feature-detail-end .button").getBoundingClientRect().top-document.querySelector(".feature-detail-end p").getBoundingClientRect().bottom>=20';
    assert.equal(await window.webContents.executeJavaScript(closingGap),true,'desktop closing button spacing');
    const slots=await window.webContents.executeJavaScript('document.querySelectorAll("img[data-screenshot]").length');
    for(let i=0;i<slots;i++){
      await window.webContents.executeJavaScript(`document.querySelectorAll('img[data-screenshot]')[${i}].scrollIntoView({behavior:'instant',block:'center'})`);
      await until(async()=>await window.webContents.executeJavaScript(`(()=>{const image=document.querySelectorAll('img[data-screenshot]')[${i}];return image.complete && image.naturalWidth>0})()`),'lazy image '+i);
    }
    await window.webContents.executeJavaScript('window.scrollTo({top:0,behavior:"instant"})');
    assert.equal(await window.webContents.executeJavaScript('document.body.innerText.includes("StepWright")'),false);
    window.showInactive();
    await new Promise(resolve=>setTimeout(resolve,180));
    writeFileSync(path.join(process.env.MARKETING_TEST_OUTPUT,'datahub-desktop.png'),(await window.capturePage()).toPNG());
    window.setSize(390,844);
    await new Promise(resolve=>setTimeout(resolve,180));
    assert.equal(await window.webContents.executeJavaScript(closingGap),true,'mobile closing button spacing');
    assert.equal(await window.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth'),true,'mobile detail overflow');
    assert.equal(await window.webContents.executeJavaScript('document.querySelector(".feature-header nav").getBoundingClientRect().height>0'),true,'mobile navigation visible');
    assert.equal(await window.webContents.executeJavaScript('document.querySelector(".feature-toc-mobile").open'),false,'mobile contents starts collapsed');
    assert.equal(await window.webContents.executeJavaScript('document.querySelector(".feature-header nav").getBoundingClientRect().bottom<=document.querySelector(".feature-header").getBoundingClientRect().bottom'),true,'mobile navigation stays inside header');
    await window.webContents.executeJavaScript('document.querySelector(".feature-toc-mobile summary").click()');
    assert.equal(await window.webContents.executeJavaScript('document.querySelector(".feature-toc-mobile nav").getBoundingClientRect().bottom<=document.querySelector(".feature-toc-mobile").getBoundingClientRect().bottom'),true,'expanded mobile contents stays in document flow');
    await window.webContents.executeJavaScript('document.querySelector(".feature-toc-mobile summary").click()');
    writeFileSync(path.join(process.env.MARKETING_TEST_OUTPUT,'datahub-mobile.png'),(await window.capturePage()).toPNG());
    await window.loadURL(process.env.MARKETING_TEST_URL+'/features/');
    assert.equal(await window.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth'),true,'mobile directory overflow');
    await until(async()=>await window.webContents.executeJavaScript('!document.querySelector("astro-island[ssr]")'),'mobile directory hydration');
    await window.webContents.executeJavaScript(`document.querySelector('[data-status-filter="planned"]').click()`);
    await until(async()=>await window.webContents.executeJavaScript('document.querySelectorAll("[data-feature-card]").length===3'),'React status');
    await window.webContents.executeJavaScript(`(()=>{const input=document.querySelector('[aria-label="Search features"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'no-such-feature-123');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(async()=>await window.webContents.executeJavaScript('Boolean(document.querySelector(".feature-empty"))'),'empty search');
    await window.webContents.executeJavaScript(`(()=>{const input=document.querySelector('[aria-label="Search features"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-status-filter="all"]').click();})()`);
    writeFileSync(path.join(process.env.MARKETING_TEST_OUTPUT,'features-mobile.png'),(await window.capturePage()).toPNG());
    window.setSize(1440,1050);
    await new Promise(resolve=>setTimeout(resolve,180));
    writeFileSync(path.join(process.env.MARKETING_TEST_OUTPUT,'features-desktop.png'),(await window.capturePage()).toPNG());
    await window.loadURL(process.env.MARKETING_TEST_URL+'/');
    for (const width of [1440, 768, 390, 320]) {
      window.setSize(width, 1050);
      await new Promise(resolve=>setTimeout(resolve,180));
      assert.equal(await window.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth'),true,'home overflow at '+width);
      assert.equal(await window.webContents.executeJavaScript('document.querySelector(".soon-more").getBoundingClientRect().top-document.querySelector(".soon-feature-grid").getBoundingClientRect().bottom>=32'),true,'field guide spacing at '+width);
      await window.webContents.executeJavaScript('document.querySelector(".soon-more").scrollIntoView({behavior:"instant",block:"end"})');
      await new Promise(resolve=>setTimeout(resolve,180));
      writeFileSync(path.join(process.env.MARKETING_TEST_OUTPUT,'home-'+width+'.png'),(await window.capturePage()).toPNG());
    }
    console.log('PASS: directory links, detail navigation, status/search filtering, valid fallback images, and desktop/mobile layouts');
    console.log('Screenshots: '+process.env.MARKETING_TEST_OUTPUT);
    app.exit(0);
  } catch(error) {console.error(error);app.exit(1);}
})();
