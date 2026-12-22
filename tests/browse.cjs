// Exercise the default route, separate from the shared apartment deep links.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const url=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  for(const width of [1360,390,320]){
   const m=width<500,p=await browser.newPage({viewport:{width,height:width===320?568:844},locale:'ko-KR',hasTouch:m,isMobile:m});
   const errors=[],requests=[];
   p.on('pageerror',e=>{console.log(e.stack.slice(0,300));errors.push(e.message)});
   p.on('request',r=>requests.push(r.url()));
   p.setDefaultTimeout(18000);
   const click=s=>p.locator(s).first().click(),wait=s=>p.waitForSelector(s);
   const fit=async()=>assert.deepEqual(await p.evaluate(()=>['body','#workspace','#filters','#browse','#scope','#detail','#dashboard','#nav','.rankFilters','.pricePair'].filter(k=>{const el=document.querySelector(k);return el?.clientWidth>0&&el.scrollWidth>el.clientWidth+2})),[]);
   const shot=async s=>{if(process.env.BODA_SCREENSHOTS){await p.waitForTimeout(850);await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'map-'+s+width+'.png')})}};
   await p.goto(url,{waitUntil:'domcontentloaded'});await wait('.priceTag');await wait('.homeRow');await fit();await shot('start');
   const compare=async()=>assert.ok(await p.evaluate(()=>{
     const ids=new Set(browse.rows.map(o=>o.a.id));
     const bounds=map.getBounds();
     const expected=all.filter(a=>(a[9]===1||a.manual)&&bounds.contains(a.slice(7,9))&&filtered(a));
     return expected.length===ids.size&&expected.every(a=>ids.has(a.id))&&[...browse.pins].every(([id,el])=>ids.has(id)&&el.querySelector('b').textContent===short(pinSummary(all[id])[2]))
   }));
   await compare();
   const initial=await p.evaluate(()=>browse.key);
   const box=await p.locator('#map').boundingBox();
   const x=box.x+box.width*.47,y=box.y+box.height*.52;
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-box.width*.28,y-16,{steps:14});await p.mouse.up();
   await p.waitForFunction(key=>browse.key!==key,initial);await p.waitForTimeout(550);await compare();
   assert.ok(!requests.some(u=>/data\/(\d{5}|stats|lookup|context|stores|network|atlas)\.js/.test(u)));
   await click('#filters [data-type="1"]');await wait('.homeRow');await compare();
   assert.ok(await p.evaluate(()=>browse.rows.every(({a,r})=>a[11]===r)));
   if(m){await click('[data-layout=detail]');await wait('.homeRow');await fit();await shot('list')}
   for(const sort of ['low','high','count','date']){
     await click('[data-sort-map="'+sort+'"]');
     assert.ok(await p.evaluate(s=>browse.rows.every(({r},i,b)=>!i||(s==='low'?r[2]>=b[i-1].r[2]:s==='high'?r[2]<=b[i-1].r[2]:s==='count'?r[3]<=b[i-1].r[3]:r[0]<=b[i-1].r[0])),sort))
   }
   if(m)await click('[data-layout=both]');
   await p.fill('#query','잠실동');await click('[data-zone="0"]');
   await p.selectOption('[data-filter=area]','b84');await wait('.homeRow');await compare();
   assert.ok(await p.evaluate(()=>browse.rows.length>0&&browse.rows.every(o=>area(o.r[1])===84)));
   await p.selectOption('[data-filter=budget]','1');
   assert.ok(await p.evaluate(()=>browse.rows.every(o=>o.r[2]<=30000)));
   await click('#filters .reset');await wait('.homeRow');await compare();
   const before=await p.evaluate(()=>[map.getZoom(),browse.rows[0].a.id,browse.rows[0].r.slice(0,3)]);
   await click('.homeRow');await wait('.pricePair');await fit();await shot('apt');
   assert.deepEqual(await p.evaluate(()=>[chosen.id,records[1][0].slice(0,3)]),before.slice(1));
   assert.ok(await p.evaluate(()=>{
     const t=state.type,last=records[t][0],from=Number([...meta.months,...(feedOK(chosen)?meta.feed.months:[])].at(-3))*100;
     const values=records[t].filter(r=>area(r[1])===area(last[1])&&r[0]>=from).map(r=>r[2]).sort((a,b)=>a-b);
     const n=values.length,mid=(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2;
     const label=document.querySelector('.recentBand').textContent;
     return label.includes(n+'건')&&label.includes(n?money(mid):'거래 없음')
   }));
   await click('.simpleActions [data-do=deals]');await wait('.deals tbody td');
   assert.ok(await p.evaluate(()=>document.querySelector('.deals').getBoundingClientRect().top<innerHeight));
   await click('#detail [data-do=listBack]');await wait('.homeRow');await compare();
   assert.ok(await p.evaluate(()=>map.getSize().y===document.querySelector('#map').clientHeight));
   assert.deepEqual(await p.evaluate(()=>[map.getZoom(),browse.rows[0].a.id,state.type]),[before[0],before[1],1]);
   await click('#filters [data-type="0"]');await wait('.priceTag');
   const id=Number(await p.locator('.priceTag').first().getAttribute('data-price-id'));
   await click('.priceTag');await wait('.pricePair');assert.equal(await p.evaluate(()=>chosen.id),id);
   await click('#detail [data-do=listBack]');await click('[data-do=areaRank]');await wait('.placeBtn');await fit();await shot('rank');
   assert.ok(await p.evaluate(()=>league.code===browse.nearest[0]));
   await click('[data-do=advancedRank]');await wait('#rankArea');await fit();
   await click('#nav [data-do=map]');await wait('.homeRow');
   if(width!==320){
    await p.fill('#query','병점역');await click('[data-rplace="0"]');await wait('.placePin');await wait('.homeRow');await fit();
    await click('[data-do=viewServices]');await wait('.rNearest strong');await fit();
    assert.ok(await p.evaluate(()=>reach.p.name==='병점역'&&reach.rows.length>0));
    await click('#scope [data-reach=tabhomes]');await wait('[data-reach-type="1"]');await click('[data-reach-type="1"]');await wait('.rListing');
    assert.ok(await p.evaluate(()=>reach.homes.length>0&&reach.homes.every(h=>getRow(h.a.id,h.b,1)[reach.period][1]===h.mid)));
    await fit();await shot('radius');
    await click('#pinbar [data-do=viewHomes]');await wait('.homeRow');
    await p.evaluate(()=>map.setZoom(10,{animate:false}));await wait('.townRow');await click('.townRow');await wait('.homeRow')
   }
   assert.deepEqual(errors,[]);console.log(width,'map bounds, sale/rent, sort, filters, back, ranking OK');await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
