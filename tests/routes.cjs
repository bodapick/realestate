const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const url=process.argv[2]||pathToFileURL(path.resolve('site/index.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined),headless:true});
 try{
  for(const width of [1360,390]){
   const errors=[],p=await browser.newPage({viewport:{width,height:878},locale:'ko-KR',hasTouch:width<500});
   p.setDefaultTimeout(55000);
   const requests=[];
   p.on('request',r=>requests.push(r.url()));
   p.on('pageerror',e=>{console.log(e.stack?.slice(0,320));errors.push(e.message)});
   const click=s=>p.locator(s).first().click(),btn=k=>click('[data-reach="'+k+'"]:visible'),shot=async k=>{if(process.env.BODA_SCREENSHOTS){await p.waitForTimeout(400);await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,k+width+'.png')})}};
   const fit=async()=>assert.ok(await p.evaluate(()=>['#scope','#scope .rContent','#canvas','body'].every(k=>{const e=document.querySelector(k);return !e||e.scrollWidth<=e.clientWidth+2})));
   await p.goto(url+'#apt=41590-2063&type=sale&area=84'+(width===390?'&travel=1&via=bus':''),{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>typeof chosen!=='undefined'&&!!records&&bandReady(84));
   if(width!==390){
     assert.ok(!requests.some(u=>/data\/(departures|foot\/|network\.js)/.test(u)));
     await btn('travel')
   }
   await p.waitForFunction(()=>trip.departures?.length);
   console.log(width,await p.evaluate(()=>[trip.activeStop.n,trip.activeStop.walk?.m,trip.stops.length,trip.departures.length,network.trips,all.length,meta.totals.geo1]));
   await fit();await shot('stops');
   await click('.tCard [data-line]');await p.waitForSelector('[data-to-stop]');await click('[data-do=close]');
   await p.fill('#tDest','수원역');await click('[data-trip="0"]');
   await p.waitForFunction(()=>trip.target&&!trip.pending);
   const inspect=()=>p.evaluate(()=>[trip.depart,trip.route?.to,trip.route?.legs.map(l=>network.routes[l.line][0]),trip.error]);
   const a=await inspect();console.log('morning',a);assert.ok(a[1]>a[0]&&a[2]?.length);
   assert.ok(await p.evaluate(()=>network.routes.every(r=>r[1]===1)&&trip.route.legs.every(l=>network.routes[l.line][6]>='2026-05-31')));
   assert.ok(!requests.some(u=>u.includes('/departures/')&&!u.includes('/rail-')));
   assert.equal(await p.locator('.liveLinks a').count(),3);
   assert.match(await p.locator('.liveLinks a').first().getAttribute('href'),/^https:\/\/map\.kakao\.com\/link\/by\/traffic\/[^/]+,37\.\d+,12\d\.\d+\/[^/]+,37\.\d+,12\d\.\d+/);
   await fit();await shot('journey');
   await p.fill('#tTime','18:10');await p.waitForFunction(()=>trip.clock==='18:10'&&!trip.pending);
   const b=await inspect();console.log('evening',b);assert.ok(b[1]>b[0]&&b[0]!==a[0]);
   assert.equal(await p.locator('[data-reach=viabus],[data-reach=viaall],[data-reach=pastBus]').count(),0);
   assert.ok(!requests.some(u=>u.includes('/data/busLines.js')||u.includes('workers.dev/v1/')||u.includes('/data/stops.js')));
   await btn('routes');await p.fill('#busFilter','서울1호선');await p.waitForSelector('#routeList [data-line]');
   await click('#routeList [data-line]');await p.waitForSelector('[data-to-stop]');await click('[data-do=close]');
   await btn('routes');await p.fill('#busFilter','');await p.waitForSelector('#routeList [data-tago]');
   const firstBus=await p.locator('#routeList [data-tago] b').first().innerText();
   await p.fill('#busFilter',firstBus);
   await p.waitForFunction(n=>document.querySelector('#busFilter')?.value===n&&document.querySelector('#routeList [data-tago] b')?.textContent===n,firstBus);
   await click('#routeList [data-tago]');await p.waitForSelector('#popbody .rDialog h3');await click('[data-do=close]');
   if(await p.evaluate(()=>!!window.bodaVersions?.busLines))assert.equal(requests.filter(u=>u.includes('/data/busLines.js')).length,1);
   assert.ok(!requests.some(u=>u.includes('/departures/')&&!u.includes('/rail-')));
   await btn('tabapply');await p.waitForSelector('.rApply');await p.waitForFunction(()=>!!linked.home.date&&Object.keys(noticePoints).length>4000);await fit();await shot('openings');
   const counts=await p.evaluate(()=>[reach.markers.length,reach.markers.filter(o=>!!o.pos).length,...Object.keys(groups).map(k=>reach.markers.filter(o=>o.group===k).length)]);
   console.log('notices, locations, five groups',counts);assert.ok(counts[0]>5000&&counts.slice(2).every(v=>v>0));
   assert.ok(await p.evaluate(()=>reach.markers.length===new Set(reach.markers.map(o=>o.group+'-'+o.no)).size));
   const sample=await p.evaluate(()=>reach.markers.find(o=>o.a?.mirror)?.no||reach.markers[0].no);
   await p.fill('#noticeSearch input',sample);await btn('findApply');
   assert.ok(await p.evaluate(n=>reach.markers.length===1&&reach.markers[0].no===n,sample));
   await btn('clearNotices');await btn('fitNotices');
   await p.selectOption('[data-option=kind]','Remndr');assert.ok(await p.evaluate(()=>reach.markers.length&&reach.markers.every(o=>o.group==='Remndr')));
   await click('.rApply');await p.waitForSelector('.rGo');await fit();
   await btn('noticeBack');await p.selectOption('[data-option=kind]','');await btn('stage2');assert.ok(await p.evaluate(()=>reach.markers.every(o=>o.status==='예정')));
   await btn('tabhomes');await p.waitForSelector('.rNearest strong');
   assert.deepEqual(await p.evaluate(()=>[reach.homes.length+reach.extra.length,all.filter(a=>a[9]===1&&gap(a.slice(7,9),reach.p.pos)<=reach.rad).length]).then(([x,y])=>[x>0,x===y]),[true,true]);
   await click('[data-near]:not([disabled])');await p.waitForSelector('.leaflet-popup .tOpen');
   if(width>500){
     await btn('filters');await btn('example');await btn('commute');await p.fill('#commuteName','수원역');await click('#commuteList button');await btn('batch');
     await p.waitForFunction(()=>commute?.stats&&!commute.running);console.log('commute',await p.evaluate(()=>commute.stats));
     assert.ok(await p.evaluate(()=>commute.stats.checked>commute.stats.none));
     await click('[data-home-trip]');await p.waitForFunction(()=>!!trip.route&&!trip.pending);await btn('backHomes');
     await btn('reset');
     const keys=require('../tools/baseline/locations.json');
     const missing=await p.evaluate(ids=>ids.filter(k=>{
        const a=byKey.get(k);
        return !a||a[9]!==1||!atlas.facts[k]||!contextDB.nearby[a.id]
     }),Object.keys(keys));
     assert.deepEqual(missing,[]);
     for(const key of ['26440-328','11590-6147','31710-1080']){
       await p.goto(url+'#apt='+key);await p.reload();
       await p.waitForFunction(k=>typeof chosen!=='undefined'&&chosen?.[2]===k&&!!records,key);
       await btn('open');await btn('rad500');await p.waitForFunction(()=>!!atlas&&!!contextDB&&!!byBand);
       assert.ok(await p.evaluate(k=>[...reach.homes,...reach.extra].some(o=>o.a[2]===k),key))
     }
   }
   assert.ok(!requests.some(u=>/api\.odcloud\.kr|apis\.data\.go\.kr|serviceKey=/.test(u)));
   assert.deepEqual(errors,[]);await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
