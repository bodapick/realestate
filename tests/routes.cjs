const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const url=process.argv[2]||pathToFileURL(path.resolve('site/index.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined),headless:true});
 try{
  for(const width of [1360,390]){
   const errors=[],p=await browser.newPage({viewport:{width,height:878},locale:'ko-KR',hasTouch:width<500});
   p.setDefaultTimeout(55000);
   p.on('pageerror',e=>{console.log(e.stack?.slice(0,320));errors.push(e.message)});
   const click=s=>p.locator(s).first().click(),btn=k=>click('[data-reach="'+k+'"]:visible'),shot=async k=>{if(process.env.BODA_SCREENSHOTS){await p.waitForTimeout(400);await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,k+width+'.png')})}};
   const fit=async()=>assert.ok(await p.evaluate(()=>['#scope','#scope .rContent','#canvas','body'].every(k=>{const e=document.querySelector(k);return !e||e.scrollWidth<=e.clientWidth+2})));
   await p.goto(url+'#apt=41590-2063&type=sale&area=84'+(width===390?'&travel=1':''),{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>typeof atlas!=='undefined'&&!!atlas&&!!byBand&&!!contextDB&&!!records&&!!linked.home.date&&Object.keys(noticePoints).length>4000);
   if(width!==390)await btn('travel');
   await p.waitForFunction(()=>trip.departures?.length);
   console.log(width,await p.evaluate(()=>[trip.activeStop.n,trip.activeStop.walk?.m,trip.stops.length,trip.departures.length,network.trips,all.length,meta.totals.geo1]));
   await fit();await shot('stops');
   await click('.tCard [data-line]');await p.waitForSelector('[data-to-stop]');await click('[data-do=close]');
   await p.fill('#tDest','수원역');await click('[data-trip="0"]');
   await p.waitForFunction(()=>trip.target&&!trip.pending);
   const inspect=()=>p.evaluate(()=>[trip.depart,trip.route?.to,trip.route?.legs.map(l=>network.routes[l.line][0]),trip.error]);
   const a=await inspect();console.log('morning',a);assert.ok(a[1]>a[0]&&a[2]?.length);
   await fit();await shot('journey');
   await p.fill('#tTime','18:10');await p.waitForFunction(()=>trip.clock==='18:10'&&!trip.pending);
   const b=await inspect();console.log('evening',b);assert.ok(b[1]>b[0]&&b[0]!==a[0]);
   await btn('viabus');await p.waitForFunction(()=>trip.mode==='bus'&&!trip.pending);
   console.log('bus',await inspect());
   assert.ok(await p.evaluate(()=>trip.route?.legs.length&&trip.route.legs.every(l=>network.routes[l.line][1]!==1)));
   await btn('routes');await p.fill('#busFilter','720-3');await p.waitForFunction(()=>document.querySelector('#routeList [data-line] b')?.textContent==='720-3');await click('#routeList [data-line]');await p.waitForSelector('[data-to-stop]');await click('[data-do=close]');
   await btn('tabapply');await p.waitForSelector('.rApply');await fit();await shot('openings');
   const counts=await p.evaluate(()=>[reach.markers.length,reach.markers.filter(o=>!!o.pos).length,...Object.keys(groups).map(k=>reach.markers.filter(o=>o.group===k).length)]);
   console.log('notices, locations, five groups',counts);assert.ok(counts[0]>5000&&counts.slice(2).every(v=>v>0));
   await p.selectOption('[data-option=kind]','Remndr');assert.ok(await p.evaluate(()=>reach.markers.length&&reach.markers.every(o=>o.group==='Remndr')));
   await click('.rApply');await p.waitForSelector('.rGo');await fit();
   await btn('noticeBack');await p.selectOption('[data-option=kind]','');await btn('stage2');assert.ok(await p.evaluate(()=>reach.markers.every(o=>o.status==='예정')));
   await btn('tabhomes');await p.waitForSelector('.rNearest strong');
   assert.deepEqual(await p.evaluate(()=>[reach.homes.length+reach.extra.length,all.filter(a=>a[9]===1&&gap(a.slice(7,9),reach.p.pos)<=reach.rad).length]).then(([x,y])=>[x>0,x===y]),[true,true]);
   await click('[data-near]:not([disabled])');await p.waitForSelector('.leaflet-popup .tOpen');
   if(width>500){
     await btn('example');await btn('commute');await p.fill('#commuteName','수원역');await click('#commuteList button');await btn('batch');
     await p.waitForFunction(()=>commute?.stats&&!commute.running);console.log('commute',await p.evaluate(()=>commute.stats));
     assert.ok(await p.evaluate(()=>commute.stats.checked>commute.stats.none));
     await click('[data-home-trip]');await p.waitForFunction(()=>!!trip.route&&!trip.pending);await btn('backHomes');
     await btn('reset');
     const key=await p.evaluate(()=>all.find(a=>a[9]!==1)[2]);
     await p.goto(url+'#apt='+key);await p.reload();await p.waitForSelector('.fCaution');await btn('fix');
     const box=await p.locator('#map').boundingBox();await p.mouse.click(box.x+box.width*.4,box.y+box.height*.57);
     await p.waitForFunction(()=>chosen.manual&&!!reach.p);await btn('reset');await p.reload();
     await p.waitForFunction(()=>!!chosen?.manual);await btn('undoFix');assert.ok(await p.evaluate(()=>!chosen.manual))
   }
   assert.deepEqual(errors,[]);await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
