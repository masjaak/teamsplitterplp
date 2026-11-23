async(page) => {
  const root='/Users/masjak/Developer/teamsplitterplp-landing-a/qa/landing-v02/screenshots/';
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1440,height:1000});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('http://127.0.0.1:5194/qa/landing-v02/preview.html',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#champions');
  await page.waitForFunction(()=>document.querySelector('.plp-hall-world').dataset.webgl==='ready',{timeout:20000});
  const hall=[];
  for(const y of [0,375,750,375,0]) {await page.evaluate(y=>scrollTo(0,y),y);await page.waitForTimeout(350);hall.push(await page.evaluate(()=>({y:scrollY,canvases:document.querySelectorAll('canvas').length,state:document.querySelector('.plp-hall-world').dataset.webgl})));}
  await page.screenshot({path:root+'hero-1440-normal.png'});
  const stack=[];
  for(const p of [0,.4,.8,.4,0]) {
    await page.evaluate(p=>{const track=document.querySelector('.plp-activity-track');scrollTo(0,track.getBoundingClientRect().top+scrollY-80+p*innerHeight*1.6)},p);
    await page.waitForTimeout(120);
    stack.push(await page.evaluate(()=>({y:scrollY,enhanced:document.querySelector('.plp-activity-section').dataset.enhanced,inert:[...document.querySelectorAll('.plp-activity-stack > *')].map(e=>e.inert)})));
    await page.screenshot({path:root+`stack-${p}-1440-normal.png`});
  }
  await page.locator('.plp-activity-copy nav a').first().focus();await page.waitForTimeout(100);
  const focusStatic=await page.locator('.plp-activity-section').getAttribute('data-enhanced');
  await page.locator('.plp-photo-selectors button').nth(1).click();
  await page.waitForTimeout(200);
  const gallerySelected=await page.locator('.plp-photo-selectors button').nth(1).getAttribute('aria-pressed');
  await page.locator('.plp-champions-selectors button').nth(1).click();
  const champion=await page.locator('.plp-champions-copy h3').innerText();
  await page.getByRole('button',{name:'Putih',exact:true}).click();
  const merch=await page.locator('#merch figure img').getAttribute('src');
  await page.getByRole('button',{name:'Ulasan QA selection specimen'}).click();
  const review=await page.locator('blockquote').innerText();
  const closing=[];
  for(const p of [0,.65,1]) {
    await page.evaluate(p=>{const section=document.querySelector('#join');scrollTo(0,section.getBoundingClientRect().top+scrollY+p*innerHeight*1.6)},p);
    await page.waitForTimeout(150);
    closing.push(await page.evaluate(()=>({enabled:document.querySelector('#join').dataset.enhanced,visibility:getComputedStyle(document.querySelector('.plp-closing-invitation')).visibility,opacity:getComputedStyle(document.querySelector('.plp-closing-invitation')).opacity})));
    await page.screenshot({path:root+`closing-${p}-1440-normal.png`});
  }
  await page.keyboard.press('Tab');await page.waitForTimeout(100);
  const closingKeyboard=await page.locator('#join').getAttribute('data-enhanced');
  const counts=[];
  for(const count of [0,1,2,5,20]) {
    await page.goto('http://127.0.0.1:5194/qa/landing-v02/preview.html#count='+count,{waitUntil:'domcontentloaded'});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('#champions');
    counts.push({count,cards:await page.locator('.plp-editorial-activity-card').count(),stage:await page.locator('.plp-activity-section').count()});
  }
  return {hall,stack,focusStatic,gallerySelected,champion,merch,review,closing,closingKeyboard,counts,pageErrors:errors};
}
