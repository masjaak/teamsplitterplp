async (page) => {
  const root = '/Users/masjak/Developer/teamsplitterplp-landing-a/qa/landing-v02';
  const html = '<!doctype html><html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>PLP presentation QA</title><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module" src="/@vite/client"></script></head><body><div id="qa-root"></div><script type="module" src="/qa/landing-v02/preview.tsx"></script></body></html>';
  await page.unroute('**/qa/landing-v02/preview.html');
  await page.route('**/qa/landing-v02/preview.html', route => route.fulfill({ contentType: 'text/html', body: html }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const results = [];
  for (const width of [375,390,430,768,1440,1920]) {
    await page.setViewportSize({width,height:width===768?1024:width<768?844:1000});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('http://127.0.0.1:5194/qa/landing-v02/preview.html',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#champions',{timeout:15000});
    await page.evaluate(()=>document.fonts.ready);
    const height=await page.evaluate(()=>document.documentElement.scrollHeight);
    for(let y=0;y<height;y+=700){await page.evaluate(y=>scrollTo(0,y),y);await page.waitForTimeout(60);}
    await page.evaluate(async()=>{await Promise.all([...document.images].map(image=>image.decode().catch(()=>{})));await document.fonts.ready;});
    await page.waitForTimeout(150);
    await page.evaluate(()=>scrollTo(0,0));
    await page.screenshot({path:`${root}/screenshots/full-${width}-reduced.png`,fullPage:true});
    await page.screenshot({path:`${root}/screenshots/hero-${width}-reduced.png`});
    results.push(await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,h1:document.querySelectorAll('h1').length,heroes:document.querySelectorAll('[data-primary-hero]').length,eventPanels:document.querySelectorAll('.plp-event-section').length,scene:document.querySelector('[data-primary-hero]').dataset.sceneState,activity:document.querySelector('.plp-activity-section').dataset.enhanced})));
    if(width===390||width===1440){
      for(const selector of ['#community','.plp-activity-section','#gallery','#map','#champions','#merch','#reviews','#join','.plp-public-footer']){
        const element=page.locator(selector);
        await element.screenshot({path:`${root}/screenshots/${selector.replace(/^[#.]/,'')}-${width}.png`});
      }
    }
  }
  return {results,pageErrors:errors};
}
