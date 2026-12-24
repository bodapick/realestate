// Small-screen scenario, causal caveats and district-only data.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const url=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await browser.newPage({viewport:{width:360,height:810},locale:'ko-KR',isMobile:true,hasTouch:true});
  const errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>requests.push(r.url().split('?')[0]));
  p.setDefaultTimeout(17000);
  const click=s=>p.locator(s).first().click(),wait=s=>p.waitForSelector(s),text=s=>p.locator(s).first().innerText();
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('body,#detail,.marketBox,.funding,.scoreProof,.compareAudit,#popbody,.loanHero')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className)),[]);
  const shot=async tag=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'out-market-'+tag+'.png')})};
  await p.goto(url+'#apt=11680-218&area=84&outlook=12');
  await wait('.bokStrip');
  const start=await text('.priceOut');
  await click('.marketPulse summary');
  assert.match(await text('.marketPulse'),/집계 중인 거래/);
  await fit();await click('.marketPulse summary');
  assert.match(await text('.projectMatch'),/은마아파트/);
  assert.match(await text('.projectMatch'),/지번 미확인/);
  assert.match(await text('.matchedSteps'),/2026-07-02/);
  await click((await p.locator('.rateTip').count())?'.rateTip':'.rateArchive summary');
  await fit();assert.equal(await p.locator('.rateArchive[open] tbody tr').count(),12);
  if(await p.locator('.rateTip').count()&&await p.evaluate(()=>!!economyFor(chosen).regime.rising[12].byShift?.[Math.round(outlookData().audit[chosen[0]].history.at(-1)[2]*100)])){
    assert.match(await text('.rateTip'),/같은 인상폭/);
    assert.match(await text('.sameRate'),/실제 급등 발견율/);
    assert.match(await text('.sameRate'),/급등 예상 중 적중률/);
    assert.match(await text('.sameRate'),/시점/);
    assert.match(await text('.sameRate'),/실제 상승 중 적중/);
  }
  await p.locator('.rateArchive').evaluate(el=>el.scrollIntoView({block:'center'}));await shot('rising');
  await click('.rateArchive summary');
  await click('.stageList > summary');await p.fill('.stageList .projectSearch','도곡');
  assert.equal(await p.locator('.stageList .stepRow:visible').count(),1);await click('.stageList > summary');
  const base=await p.evaluate(()=>pickRow(chosen)[7][1]);
  assert.deepEqual(await p.evaluate(()=>[150000,150001,250000,250001].map(policyCap)),[60000,40000,40000,20000]);
  await click('.marketBox details:not(.stageList):has(.projectSearch) summary');
  await p.fill('.marketBox details:not(.stageList) > .projectSearch','은마');await wait('.projects .eventLine:visible');
  assert.match(await text('.marketBox details:not(.stageList) > .projects'),/은마아파트/);
  await p.fill('.marketBox details:not(.stageList) > .projectSearch','없는정비구역');assert.equal(await p.locator('.projects .eventLine:visible').count(),0);
  await click('.marketBox details:not(.stageList):has(.projectSearch) summary');
  await click('.funding summary');await p.fill('.apr','5');await p.fill('.levy','20000');
  await p.check('.cap');
  const cash=await p.evaluate(v=>money(v-Math.min(policyCap(v),v/2)+20000),base);
  assert.ok((await text('.loanResults')).includes(cash));
  await p.locator('.funding').evaluate(el=>el.scrollIntoView({block:'center'}));await fit();await shot('scenario');
  await p.fill('.apr','-1');assert.match(await text('.loanResults'),/입력하세요/);
  assert.equal(await text('.priceOut'),start);
  await p.fill('.apr','5');await click('.horizonPick [data-map-h="0"]');
  assert.equal(await p.inputValue('.levy'),'20000');assert.equal(await p.isChecked('.cap'),true);
  await click('.horizonPick [data-map-h="1"]');
  await click('.areaAudit summary');assert.equal(await p.locator('.areaAudit tbody tr').count(),7);await fit();await click('.areaAudit summary');
  await click('.sensitivity summary');assert.match(await text('.sensitivity'),/오차율/);
  await click('.marketBox details:last-child summary');await fit();
  await click('.proof [data-do=method]');await click('.monthlyAudit summary');
  assert.equal(await p.locator('.monthlyAudit table:first-of-type tbody tr').count(),19);
  assert.match(await text('.monthlyAudit .surge'),/예상했으나 미달/);
  assert.match(await text('.monthlyAudit .surge'),/급등 예상 중 적중/);
  assert.match(await text('.monthlyAudit'),/놓친 상승/);
  assert.match(await text('.monthlyAudit'),/상승을 예상했지만 오르지 않은 경우/);
  await fit();await click('.monthlyAudit summary');await click('.compareAudit summary');
  assert.ok(await p.locator('.compareAudit tbody tr').count()>1);await fit();await click('#pophead button');
  await click('.outLinks [data-do=research]');await click('.scoreProof summary');await fit();assert.match(await text('.driverCheck'),/상환/);
  await click('.cutReview summary');assert.equal(await p.locator('.cutReview tbody tr').count(),7);await fit();
  assert.match(await text('.scoreProof'),/조건부/);
  await p.locator('.scoreProof').evaluate(el=>el.scrollIntoView({block:'center'}));await shot('scores');
  const result=await p.evaluate(()=>({end:meta.months.at(-1),score:evaluation(chosen,pickRow(chosen)).score,rate:economyFor(chosen).rates.at(-1)}));
  assert.ok(result.score>0&&result.score<100);
  assert.equal(requests.filter(x=>/\/data\/(forces|stats|context|atlas|peers)\.js$|bok\.or\.kr|data\.go\.kr|fsc\.go\.kr/.test(x)).length,0);
  await p.setViewportSize({width:1360,height:870});
  await p.goto('about:blank');await p.goto(url+'#apt=41590-2063&area=84&research=1');await wait('.valueHero');await fit();
  const check=await p.evaluate(()=>{
    const r=pickRow(chosen),e=evaluation(chosen,r),count=r[7][0];
    return e.score>0&&e.score<100&&e.volume===100*count/(count+10)&&Math.abs(e.factors[0]-.8*e.price-.2*e.volume)<1e-8
  });
  assert.equal(check,true);
  assert.deepEqual(errors,[]);
  console.log('market audit, rates, policy limits, reconstruction, 84m² scores OK',result);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
