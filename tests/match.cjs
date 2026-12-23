// End-to-end checks against the versioned Pages build. No third-party service is needed.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path');
(async()=>{
 const b=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'ko-KR'});
  const errors=[],requests=[];
  const snap=async file=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'fit-'+file+'.png')})};
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,260))});
  p.on('request',r=>requests.push(r.url()));p.setDefaultTimeout(17000);
  const req=n=>requests.filter(x=>x.includes('/data/'+n+'.js')).length;
  const pick=(name,v)=>p.selectOption('[name="'+name+'"]',String(v));
  const click=s=>p.locator(s).first().click(),wait=s=>p.waitForSelector(s),text=s=>p.locator(s).first().innerText();
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>['body','#dashboard','#detail','.mfFrame','#mfSide','.mfCard','#matchForm'].filter(k=>{
     const el=document.querySelector(k);return el?.clientWidth&&el.scrollWidth>el.clientWidth+2
  })),[]);
  const checkOffers=async(type,cap)=>{
    const links=p.locator('.mfCard').first().locator('.mfOffers a');
    assert.equal(await links.count(),2);
    const info=await p.locator('.mfCard .mfPrice').first().innerText();
    const size=Math.floor(+info.match(/전용 ([0-9.]+)㎡/)[1]);
    for(const i of [0,1]){
      const a=links.nth(i);
      const u=new URL(await a.getAttribute('href'));
      assert.equal(u.origin+u.pathname,'https://fin.land.naver.com/map/redirect');
      assert.equal(u.searchParams.get('tradeTypes'),type?'B1':'A1');
      assert.equal(u.searchParams.get(type?'warrantyPrice':'dealPrice'),i||!cap?null:'0-'+cap);
      assert.equal(u.searchParams.get(type?'dealPrice':'warrantyPrice'),null);
      assert.equal(u.searchParams.get('space'),i?null:size+'-'+(size+1));
      assert.equal(await a.getAttribute('rel'),'noopener noreferrer');
      assert.equal(await a.getAttribute('target'),'_blank')
    }
    assert.ok(!requests.some(x=>x.includes('naver.com/')))
  };
  const apply=async()=>{await click('#matchForm [type=submit]');await wait('.mfResultBar')};
  await p.goto(process.argv[2]+'#apt=41590-47&type=sale',{waitUntil:'domcontentloaded'});
  await wait('.deals tbody');await snap('unit');
  assert.match(await text('.sizeLine'),/20평/);assert.match(await text('.sizeLine'),/23평/);
  assert.doesNotMatch(await text('#detail'),/잠정/);
  assert.equal(req('fitSale')+req('fitPlaces')+req('homeFinder'),0);
  await click('.dealFilter [data-size="59"]');await snap('contracts');
  assert.ok(await p.evaluate(()=>state.size===59&&document.querySelectorAll('.dealNet').length>0&&[...document.querySelectorAll('.dealNet')].every(x=>x.textContent.startsWith('59.'))));
  await click('[data-do=unitGuide]');assert.match(await text('#popbody'),/76.843/);await click('[data-do=close]');
  await click('#nav [data-do=match]');await wait('#matchForm');await snap('form');
  await click('[data-fit=budget5]');await p.fill('[name=minSize]','30');
  await pick('age',15);await pick('school',10);
  await p.fill('#mfWork','강남');await click('#mfStops button');await click('[data-fit=save]');await apply();
  console.log('search',await text('.mfResultBar'));await snap('results');await fit();
  if(await p.locator('.mfEmpty').count()){await click('[data-fit=relaxBudget]');await wait('.mfCard')}
  await wait('.mfCard');
  assert.match(await text('.mfResultBar'),/강남역/);
  await checkOffers(0,await p.locator('[name=cap]').inputValue()*100000000);
  await click('.mfCard summary');await fit();await snap('reason');
  if(!process.argv[2].startsWith('https')){
    await click('[data-fit=check0]');
    await p.waitForFunction(()=>document.querySelector('[data-fit=check0]')?.innerText.includes('다시 확인'),null,{timeout:45000});
    console.log('route',await text('.mfRoute'));
  }
  await click('.mfCard .comparePin');await click('.mfCard .mfSave');
  await click('[data-fit=compare]');await wait('.scrollTable');assert.match(await text('.scrollTable'),/가까운 초등학교/);await click('[data-do=close]');
  await click('[data-fit=toggle]');await wait('.mfMarker');await snap('map');
  await click('[data-fit=toggle]');const name=await text('.mfName');
  await click('.mfName');await wait('.deals');assert.equal(await text('#detail h1'),name);
  await click('.mfBack');await wait('.mfName');assert.equal(await text('.mfName'),name);
  await click('#saved');await wait('.watchPair');assert.match(await text('.watchPair'),/매매/);await click('[data-do=close]');
  await click('[data-fit=edit]');await click('[data-fit=reset]');await click('[data-set=type][data-val="1"]');
  await pick('province','경기');await pick('code',41595);await p.fill('[name=cap]','6');await apply();
  await wait('.mfCard');assert.match(await text('.mfCard'),/전세/);
  await checkOffers(1,600000000);await snap('rent');
  await click('[data-fit=edit]');await p.fill('[name=cap]','0.001');await apply();await wait('.mfEmpty');
  await click('[data-fit=relaxBudget]');await wait('.mfCard');
  await click('[data-fit=edit]');await click('[data-fit=restore]');await wait('.mfResultBar');
  for(const width of [320,360,430,768,1360]){await p.setViewportSize({width,height:860});await fit();if(width===1360)await snap('wide')}
  await click('#nav [data-do=map]');await click('#nav [data-do=map]');await wait('.homeRow');
  await click('.mapShift');await wait('.shiftText');await snap('movement');
  assert.equal(req('atlas')+req('peers')+req('context')+req('stats'),0);
  assert.deepEqual(errors,[]);
  assert.ok(req('fitPlaces')<=1&&req('fitSale')<=1&&req('fitRent')<=1);
  console.log('Units, trip, empty results, save, compare, navigate, map and sizes OK')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
