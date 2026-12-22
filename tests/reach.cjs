const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const root=process.argv[2]||pathToFileURL(path.resolve('site/index.html')).href;
(async()=>{
let browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined),headless:true}),errors=[];
for(const width of [1360,390]){
 const p=await browser.newPage({viewport:{width,height:878},locale:'ko-KR',hasTouch:width<500});
 p.setDefaultTimeout(45000);
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,390));errors.push(e.message)});
 const click=async s=>p.locator(s).first().click(),wait=async s=>p.waitForSelector(s),read=async s=>p.locator(s).first().innerText(),btn=k=>click('[data-reach="'+k+'"]:visible'),shot=async k=>{if(process.env.BODA_SCREENSHOTS){await p.waitForTimeout(850);await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,k+width+'.png')})}};
 await p.goto(root+'#apt=41590-2063&type=sale&area=84',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof chosen!=='undefined'&&!!records&&bandReady(84));
 await click('.dealCheck>summary');await wait('.rPrice');console.log(width,(await read('.rPrice')).slice(0,100));await shot('overview');
 await click('[data-do=grade]');console.log('grade',(await read('#popbody')).slice(0,132));await click('[data-do=close]');
 await p.fill('#query','병점노을로 31');await wait('#results [data-apt]');assert.match(await read('#results'),/병점역아이파크캐슬/);
 await p.fill('#query','병점역');await click('[data-rplace="0"]');await click('[data-do=placeRadius]');await p.waitForFunction(()=>reach.p?.rows?.length>0);await btn('filters');
 await p.waitForFunction(()=>!!contextDB&&!!atlas);await btn('example');
 console.log('1km',await p.evaluate(()=>[reach.p.name,reach.p.rows.length,reach.homes.map(v=>v.a[3]),reach.rows.filter(r=>r.dup).length]));
 assert.equal(await p.evaluate(()=>reach.p.rows.length),1354);
 assert.ok(await p.evaluate(()=>reach.homes.length>0&&reach.homes.every(h=>h.mid<=50000&&h.b===84&&h.count>=3)));
 console.log('pin coordinates',await p.evaluate(()=>reach.p.pos));
 await btn('commute');await p.fill('#commuteName','수원역');await click('#commuteList button');assert.ok(await p.evaluate(()=>reach.homes.some(h=>h.trip>0)));await btn('commute');await click('[data-dest="-1"]');
 await btn('heat');await btn('heat');
 await shot('scope');await btn('trend');await wait('#trendRange');await click('#playTrend');await click('[data-do=close]');
 await p.selectOption('[data-option=basis]','last'); console.log('latest',await p.evaluate(()=>reach.homes.map(v=>v.a[3])));
 assert.ok(await p.evaluate(()=>reach.homes.length>0&&reach.homes.every(h=>h.last<=50000)));
 await click('[data-home="0"]');await wait('.rReturn');await btn('resume');await btn('rad500');await p.waitForFunction(()=>reach.p?.radius===500);
 assert.equal(await p.evaluate(()=>reach.rows.length),571);
 await btn('tabservices');await wait('.rNearest strong');await btn('cat7');await wait('.rService');console.log('food',await p.evaluate(()=>reach.filtered.length));assert.equal(await p.evaluate(()=>reach.filtered.length),170);
 await btn('walk');await p.waitForFunction(()=>reach.p.walk&&!reach.p.walk.busy);console.log('roads',await p.evaluate(()=>[reach.p.walk.error,reach.p.walk.lines?.length,reach.p.walk.near,reach.p.walk.rail]));await btn('walk');
 await btn('history');await wait('#popbody .rTable');console.log('history',await read('#popbody .rTable tr:nth-child(2)'));await click('[data-do=close]');
 await btn('bus');await p.waitForFunction(()=>reach.localBus?.stops?.length>0);await btn('routes');await wait('#routeList');console.log('bus',(await read('#routeList')).slice(0,70));await click('[data-do=close]');
 await btn('dups');await btn('cat-2');await shot('near');
 await btn('tabcompare');await btn('second');const box=await p.locator('#map').boundingBox();await p.mouse.click(box.x+box.width*.4,box.y+box.height*.54);await wait('#scope .rTable');await p.waitForFunction(()=>!!reach.b?.rows);await shot('compare');
 await btn('options');const share=await p.inputValue('#linkPin');await click('[data-do=close]');
 await btn('tabapply');await wait('.rApply');await p.waitForFunction(()=>Object.keys(linked.home.rows).length>4000);await click('.rApply');await wait('.rGo');await shot('notice');
 await btn('tabplans');await wait('.rApply');console.log('plans',await p.locator('.rApply').count());
 await btn('tabhomes');await btn('rad2000');await p.waitForFunction(()=>reach.p.radius===2000);assert.ok(await p.evaluate(()=>reach.p.rows.length>1354));
 await btn('shape');for(const [x,y] of [[.42,.46],[.55,.45],[.5,.60]])await p.mouse.click(box.x+box.width*x,box.y+box.height*y);
 await btn('finish');assert.equal(await p.evaluate(()=>reach.shape.length),3);await btn('unshape');
 if(width>500){await btn('tabservices');const pdf=await p.pdf({format:'A4'});assert.ok(pdf.length>6000);console.log('pdf',pdf.length)}
 await btn('reset');await btn('pick');await p.mouse.click(box.x+box.width*.6,box.y+box.height*.5);await wait('#scope');await p.waitForFunction(()=>reach.p?.rows?.length>0);console.log('pin',await p.evaluate(()=>[reach.p.name,reach.rows.length]));
 await btn('custom');await p.fill('#manualRad','750');await btn('radius');await p.waitForFunction(()=>reach.p.radius===750);await btn('save');await btn('saved');await wait('[data-pin-index]');await click('[data-do=close]');
 await btn('reset');
 await p.goto(share);await p.reload();await p.waitForFunction(()=>reach.tab==='compare'&&reach.b?.radius===500);
 assert.equal(await p.evaluate(()=>reach.band),84);
 await p.waitForFunction(()=>!!byBand&&!!atlas&&!!contextDB&&reach.rows.length>0);
 await p.close()
}
await browser.close();assert.deepEqual(errors,[])
})().catch(e=>{console.error(String(e).slice(0,600),e.stack?.split('\n').slice(-2));process.exit(1)})
