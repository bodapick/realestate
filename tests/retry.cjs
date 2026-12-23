// Simulate interrupted downloads in a local release without touching any external API.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const url=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await browser.newPage({viewport:{width:375,height:812},locale:'ko-KR',isMobile:true,hasTouch:true});
  const errors=[],req=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>req.push(r.url()));
  const count=k=>req.filter(u=>u.includes('/data/'+k+'.js')).length;
  const click=s=>p.locator(s).first().click();
  for(const key of ['stats','linked','series']){
    let fail=true;
    await p.route('**/data/'+key+'.js*',r=>{
      if(!fail)return r.continue();
      fail=false;return r.abort()
    })
  }
  await p.goto(url+'#apt=11710-6346&area=84');
  await p.waitForFunction(()=>!!records&&bandReady(84));
  assert.equal(count('bands/84'),1);assert.equal(count('stats'),0);
  const prices=()=>p.evaluate(()=>[0,1].map(t=>{
    state.type=t;const result=all.map(a=>pinSummary(a));state.type=0;return JSON.stringify(result)
  }));
  const initial=await prices();
  await click('#nav [data-do=rank]');await p.waitForSelector('.placeBtn');
  assert.equal(count('rolling'),1);assert.equal(count('stats'),0);
  await click('[data-do=rankLive]');await click('[data-do=retryAnalysis]');await p.waitForSelector('.placeBtn');
  assert.equal(count('stats'),2);
  const loaded=await prices();
  assert.ok(loaded[0]===initial[0]&&loaded[1]===initial[1],'sale/rent 84㎡ prices differ');
  await click('#nav [data-do=map]');
  await click('#commerce [data-reach=apply]');await click('[data-do=retryScope]');await p.waitForSelector('.rApply');
  assert.equal(count('linked'),2);assert.equal(count('noticePoints'),1);
  await click('[data-reach=reset]:visible');
  await p.evaluate(async()=>{
    const codes=Array.from(byDistrict.keys()).slice(0,9);
    for(const code of codes)await requestArea(code)
  });
  assert.ok(await p.evaluate(()=>loads.size<=6&&loads.has(chosen[0])));
  assert.equal(count('series'),0);
  await click('#nav [data-do=market]');await click('[data-do=retrySeries]');await p.waitForSelector('#dashboard h1');
  await click('#dashboard [data-week="52"]');assert.equal(count('series'),2);
  assert.ok(await p.evaluate(()=>meta.idx.every(row=>row[3].length===meta.dates.length)&&state.week===52));
  assert.deepEqual(errors,[]);
  console.log('84㎡ sale and rent match full snapshot. Retry, deduplication and cache limit OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
