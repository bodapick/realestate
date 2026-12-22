// Only BodaPick is loaded. Intercept the deliberately clicked external link.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const root=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  for(const width of [1360,390,320]){
   const mobile=width<500;
   const ctx=await browser.newContext({viewport:{width,height:width===320?568:844},hasTouch:mobile,isMobile:mobile,locale:'ko-KR'});
   const p=await ctx.newPage(),errors=[],requests=[],links=[];
   p.setDefaultTimeout(16000);
   p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack.slice(0,280))});
   p.on('request',r=>requests.push(r.url()));
   await ctx.route('https://fin.land.naver.com/**',r=>{links.push(r.request().url());return r.fulfill({status:200,contentType:'text/plain',body:'external link test'})});
   const shot=async k=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'listing-'+k+width+'.png')})};
   const goto=async hash=>{await p.goto(root+hash,{waitUntil:'domcontentloaded'})};
   const click=async sel=>p.locator(sel).first().click();
   const link=async (sel,i=0)=>{
     const el=p.locator(sel+' a').nth(i);
     await el.waitFor({state:'visible'});
     assert.equal(await el.getAttribute('rel'),'noopener noreferrer');
     assert.equal(await el.getAttribute('target'),'_blank');
     const u=new URL(await el.getAttribute('href'));
     assert.equal(u.origin+u.pathname,'https://fin.land.naver.com/map/redirect');
     assert.equal(u.searchParams.get('realEstateTypes'),'A01-A04');
     assert.ok(u.searchParams.get('layer'));
     return Object.fromEntries(u.searchParams)
   };
   const fit=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('body,#popbody,.offerFields,.offerStrip,.offerCard')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className)),[]);
   await goto('#map=37.20683,127.03313,15&type=rent');
   const mapSel='#browse .offerStrip';
   const start=await link(mapSel);
   assert.equal(start.tradeTypes,'B1');assert.equal(start.center,'127.03313-37.20683');
   assert.ok(!start.warrantyPrice&&!start.dealPrice&&!start.space);
   await click(mapSel+' button');await p.waitForSelector('#popup[open]');await click('#pophead button');
   assert.ok(!requests.some(u=>/data\/(stats|lookup|atlas|context|\d{5})\.js/.test(u)));
   if(mobile){
    await click('[data-layout=map]');assert.equal((await link('.mapOffers')).tradeTypes,'B1');await shot('map');
    await click('[data-layout=both]')
   }
   await p.selectOption('[data-filter=budget]','1');
   assert.equal((await link(mapSel)).warrantyPrice,'0-300000000');
   await click('#filters [data-type="0"]');
   await p.selectOption('[data-filter=budget]','2');
   await p.selectOption('[data-filter=area]','2');
   const sale=await link(mapSel);
   assert.equal(sale.tradeTypes,'A1');assert.equal(sale.dealPrice,'300010000-600000000');
   assert.ok(!sale.warrantyPrice);assert.equal(sale.space,'60-85');assert.equal(sale.exclusiveSpaceMode,'true');
   await p.evaluate(()=>map.setView([37.5135,127.0815],16,{animate:false})&&true);
   await p.waitForFunction(()=>document.querySelector('#browse .offerStrip a')?.href.includes('center=127.08150-37.51350'));
   assert.equal((await link(mapSel)).zoom,'16');
   await fit();
   assert.equal(links.length,0);
   const href=await p.getAttribute(mapSel+' a','href');
   const [tab]=await Promise.all([ctx.waitForEvent('page'),click(mapSel+' a')]);
   await tab.waitForLoadState();assert.deepEqual(links,[href]);await tab.close();
   await p.goto('about:blank');
   await goto('#apt=41590-2063&type=sale&area=84');
   const detail='#detail .offerStrip';
   const a=await link(detail),b=await link(detail,1);
   assert.equal(a.tradeTypes,'A1');assert.equal(b.tradeTypes,'B1');assert.equal(a.space,'84-85');assert.equal(b.space,a.space);
   assert.equal(b.zoom,'17');assert.equal(a.center,await p.evaluate(()=>here().reverse().map(v=>v.toFixed(5)).join('-')));
   await p.selectOption('[data-filter=budget]','5');assert.equal((await link(detail,1)).warrantyPrice,'2000010000-Infinity');
   await click('#filters .reset');await fit();
   await click('[data-do=noteOffer]');await p.selectOption('#offerBand','84');
   await p.fill('#offerPrice','85000');await p.fill('#offerUrl','https://naver.me.example.org/test');
   await click('#offerForm [type=submit]');
   assert.ok(await p.evaluate(()=>!document.querySelector('#offerUrl').validity.valid));
   assert.ok(await p.evaluate(()=>['javascript:alert(0)','http://naver.me/x','https://u:pw@naver.me','https://fake.com','https://naver.me@fake.com/'].every(x=>!offerSource(x))));
   await p.fill('#offerUrl','https://naver.me/example');await p.fill('#offerMemo','<b>인용</b>');
   await shot('form');await fit();
   await click('#offerForm [type=submit]');await p.waitForSelector('.offerCard');
   assert.equal(await p.locator('.offerCard p').innerText(),'<b>인용</b>');
   assert.equal(await p.locator('.offerCard a').getAttribute('href'),'https://naver.me/example');
   await click('#popup [data-do=noteOffer]');await p.selectOption('#offerType','1');await p.selectOption('#offerBand','84');
   await p.fill('#offerPrice','40000');await click('#offerForm [type=submit]');
   await p.waitForSelector('.offerCard:nth-of-type(2)');await fit();await shot('list');
   assert.ok(await p.evaluate(()=>{
     const from=+meta.months.at(-6)*100,end=+meta.months.at(-1)*100+31;
     return offers.length===2&&offers.every(o=>{
       const prices=records[o.t].filter(r=>area(r[1])===84&&r[0]>=from&&r[0]<=end).map(r=>r[2]);
       return o.base[0]===prices.length&&o.base[1]===median(prices)
     })
   }));
   await p.evaluate(()=>localStorage.setItem('boda-offers',JSON.stringify([...offers,{key:chosen[2],b:84,price:99000,date:'기존 기록'}])));
   await p.reload({waitUntil:'domcontentloaded'});await click('#detail [data-do=listBack]');
   await click(mapSel+' button');await p.waitForSelector('.offerCard:nth-of-type(3)');
   assert.match(await p.locator('#popbody').innerText(),/기존 기록/);
   await click('.offerCard:has-text("기존 기록") [data-remove]');
   assert.equal(await p.locator('.offerCard').count(),2);
   await click('.offerCard:has-text("전세") [data-offer-apt]');await p.waitForSelector('.pricePair');
   assert.equal(await p.evaluate(()=>state.type),1);
   if(width!==320){
     await p.evaluate(()=>{reach.tab='homes';reach.band=84;reach.cap=50000;setPoint([37.20683,127.03313],'병점역')});
     const r=await link('#scope .offerStrip');assert.equal(r.center,start.center);assert.equal(r.warrantyPrice,'0-500000000');assert.equal(r.space,'84-85');
     await fit()
   }
   if(width===1360){
     // A stale comparison must remain usable offline and refresh only on demand.
     await p.evaluate(()=>localStorage.setItem('boda-offers',JSON.stringify(offers.map(o=>({...o,base:[5,50000,'2022.01']})))));
     await p.goto('about:blank');
     const count=()=>requests.filter(u=>u.includes('/data/stats.js')).length;
     const before=count();
     await goto('#map=37.20683,127.03313,15&type=rent');await click(mapSel+' button');
     await p.waitForSelector('[data-do=refreshOffers]');assert.equal(count(),before);
     await click('[data-do=refreshOffers]');await p.waitForSelector('.offerCard');
     assert.ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('boda-offers')).every(o=>o.base[2]===asOf())));
     assert.equal(count(),before+1)
   }
   assert.equal(links.length,1);assert.deepEqual(errors,[]);
   console.log(width,'map, listing filters, no prefetch, saved prices, safe links, legacy notes OK');
   await ctx.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
