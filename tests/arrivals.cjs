const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const root=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
const live=root.startsWith('https://bodapick.github.io/realestate/');
(async()=>{
 const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined),headless:true});
 try{
   for(const width of [1360,390]){
     const p=await browser.newPage({viewport:{width,height:854},locale:'ko-KR',hasTouch:width<500});
     const errors=[],req=[];
     p.setDefaultTimeout(32000);
     p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
     p.on('request',r=>req.push(r.url()));
     const api='https://bodapick-arrivals.bodapick.workers.dev/v1/';
     const hits=()=>req.filter(u=>u.startsWith(api)),tiles=()=>req.filter(u=>u.includes('/data/bus/'));
     if(!live)await p.route(api+'**',async r=>{
       const node=r.request().url().split('/').at(-1);
       const rows=[{route:'220',remaining:4,seconds:210},{route:'H2',remaining:6,seconds:555},{route:'<abc>',remaining:null,seconds:1329}];
       return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},status:hits().length===3?429:200,json:hits().length===3?{error:'busy'}:{at:Date.now(),node,rows:hits().length===2?[]:rows}})
     });
     const click=s=>p.locator(s).first().click();
     await p.goto(root+'#apt=41590-2063&type=sale&area=84',{waitUntil:'domcontentloaded'});
     await p.waitForSelector('[data-bus=apt]:visible');
     assert.equal(hits().length+tiles().length,0);
     await click('[data-bus=apt]:visible');
     await p.waitForSelector('.busTime');
     await p.waitForFunction(()=>document.querySelector('#busStop span')?.textContent.length||document.querySelector('#busFeed .busEmpty'));
     const summary=(await p.locator('#busStop').innerText())+' '+(await p.locator('#busFeed').innerText());
     console.log(width,summary.slice(0,160).replaceAll('\n',' '));
     assert.equal(hits().length,1);assert.equal(tiles().length,1);
     assert.ok(!req.some(u=>/data\/stops\.js|apis\.data\.go\.kr/.test(u)));
     assert.match(hits()[0],/\/v1\/\d+\/GGB\d+$/);
     assert.ok(await p.evaluate(()=>['body','#busPanel','#popup'].every(k=>{let el=document.querySelector(k);return el.scrollWidth<=el.clientWidth+2})));
     if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'arrival'+width+'.png')});
     await click('#busRefresh');assert.equal(hits().length,1);
     if(live){
       await click('#busAlternates [aria-pressed=false]');
       await p.waitForSelector('.busTime');
       assert.match(await p.locator('#busStop').innerText(),/GGB233000218/);
       console.log('Alternate stop:',(await p.locator('#busFeed').innerText()).slice(0,96).replaceAll('\n',' '));
     }
     if(!live){
       await p.selectOption('#busSelect',{index:1});await p.waitForSelector('#busFeed .busEmpty');assert.match(await p.locator('#busFeed').innerText(),/예고가 없습니다/);
       await p.selectOption('#busSelect',{index:0});await click('#busAlternates [aria-pressed=false]');await p.waitForSelector('#busFeed [role=alert]');assert.match(await p.locator('#busFeed').innerText(),/몰렸/);
       await p.selectOption('#busSelect',{index:0});await p.waitForSelector('#busFeed li');assert.equal(hits().length,3);
     }
     await click('[data-do=close]');
     await click('[data-reach=travel]:visible');await click('[data-bus=near]:visible');
     await p.waitForSelector('.busTime');
     assert.equal(tiles().length,1);
     await click('[data-do=close]');await click('[data-reach=tabservices]:visible');
     await click('[data-reach=bus]:visible');await click('.rNote [data-bus]');
     await p.waitForSelector('.busTime');assert.equal(tiles().length,1);
     assert.ok(!req.some(u=>u.includes('/data/stops.js')||u.includes('/data/busLines.js')));
     await click('[data-do=close]');
     for(const radius of [500,1000,2000]){
       await click('[data-reach=rad'+radius+']:visible');
       await p.waitForFunction(r=>reach.localBus?.rad===r&&!!reach.localBus.stops,radius);
       assert.ok(await p.evaluate(r=>reach.localBus.stops.every(s=>s.m<=r),radius));
     }
     assert.equal(tiles().length,1);
     assert.deepEqual(errors,[]);
     console.log('API requests',hits().length,'stop tiles',tiles().length);
     await p.close()
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
