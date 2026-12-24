// Exercise the small on-demand forecast, area selection, historical replay and
// the transition to the full ranking without calling any external listing API.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const url=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},locale:'ko-KR',isMobile:true,hasTouch:true});
  const errors=[],requests=[];
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack.slice(0,320))});
  p.on('request',r=>requests.push(r.url().split('?')[0]));p.setDefaultTimeout(18000);
  const wait=s=>p.waitForSelector(s),click=s=>p.locator(s).first().click(),hits=k=>requests.filter(x=>x.endsWith('/data/'+k+'.js')).length;
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('body,#detail,#workspace,#dashboard,#popbody,.proof,.outTotal,.outTargets,.rankNumber,.subtabs,.previewF')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className)),[]);
  const shot=async tag=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'out-'+tag+'.png')})};
  await p.goto(url+'#apt=11710-6346&area=84');await wait('.previewF');await fit();await shot('start');
  assert.equal(hits('outlook')+hits('stats'),0);
  const correction=await p.evaluate(()=>{
    const sample=[[0,0,90,1],[0,0,100,5],[0,0,110,10]];
    return [floorMix(sample,100),floorMix([...sample,[0,0,123,11]],100)]
  });
  assert.equal(correction[0],.35*Math.log(1.05));assert.equal(correction[1],0);
  assert.equal(await p.evaluate(()=>{
    const pressure=demandCheck(.03,45000,100,['202611',0,.75,0,.01,[-.04,60,20,2,8,10],.02]);
    const relief=demandCheck(.03,45000,100,['202611',0,.75,0,.01,[.05,20,60,8,2,10],0]);
    const flat=demandCheck(0,70000,84,['202611',.02,.75,0,0,[0,50,50,10,10,20],0]);
    const turn=(shift,right,base=11000)=>confirmMarket(0,base,84,['202611',0,shift,0,-.01,[0,100,right,24,4,45],.015],0);
    const example=(shift,n)=>balanceForecast(.03,6000,84,['202611',.03,shift,0,-.01,[0,220,80,21,21,45],0],.02,0,n);
    return Math.abs(example(0,4)-.0218625)<1e-10&&example(.75,1)===.03&&example(.75,4)>.03&&pressure<0&&relief>pressure+.035&&Math.abs(flat+.05)<1e-9&&
      turn(0,100)>0&&turn(0,200)===0&&turn(.75,40)>0&&turn(.75,40,90000)<0
  }),true);
  await click('.previewF');await wait('.priceOut');await fit();await shot('summary');
  assert.equal(hits('outlook'),1);
  assert.equal(await p.locator('.outTargets button').count(),3);
  for(let h of [0,2,1]){
    await click('.horizonPick [data-map-h="'+h+'"]');
    const result=await p.evaluate(h=>{
      const r=pickRow(chosen),f=scenario(r,h),trades=records[0].filter(t=>area(t[1])===84);
      const data=outlookData(),hist=data.audit[chosen[0]].history;
      const replay=replayBase(sampleMonths(trades),meta.months.length,hist.at(-1),h);
      const entries=historicalChecks(chosen,trades,h);
      return {match:replay.base===r[7][1]&&Math.abs(replay.change-f.change)<.00501,
        range:f.mid>f.lo&&f.mid<f.hi&&rangeError(chosen,h)>=data.eval[monthsF[h]].all[3],
        count:entries.length,date:entries.every(x=>x.ym<x.target&&x.target<=meta.months.at(-1)),
        chosen:state.horizon===h&&lab.h===h&&location.hash.includes('outlook='+monthsF[h]),
        visible:document.querySelector('.outTotal').innerText.includes(money(f.mid)),summary:document.querySelector('.outTotal').innerText}
    },h);
    console.log(h,result.summary);
    assert.ok(result.match&&result.range&&result.count&&result.date&&result.chosen&&result.visible,JSON.stringify(result));
  }
  assert.match(await p.locator('[data-do=outProof]').first().innerText(),/(지역|전국) 과거 오차 [0-9.]+%/);
  assert.equal(await p.evaluate(()=>{
    const sample=[[0,100,42000,1,1],[0,100,45000,5,0],[0,100,48000,10,0]];
    const r=priceMix(sample,45000,0);
    return r.floors===0&&Math.abs(r.total-.25*Math.log(46500/45000))<1e-9&&priceMix(sample,45000,.25).floors>0
  }),true);
  await click('[data-do=outProof]');await click('.pastCalls summary');await wait('.pastCalls td');await shot('validation');await fit();
  await click('.proof [data-do=method]');await wait('#popup[open] .method');await fit();await click('#pophead button');
  await p.fill('#manualPrice','100000');
  await p.locator('#stressSlider').press('End');
  assert.match(await p.locator('#trial').innerText(),/11.50억/);
  assert.equal(hits('stats')+hits('atlas')+hits('peers')+hits('context'),0);
  assert.equal(await p.locator('.peerOut').count(),3);
  await click('.outLinks [data-do=research]');await wait('.valueHero');await fit();await shot('local-value');
  await click('.valueSummary [data-do=explainValue]');await wait('#popup[open] .method');await click('#pophead button');
  const local=await p.locator('.valueSummary').innerText();
  assert.ok(await p.evaluate(()=>{
    const e=evaluation(chosen,pickRow(chosen)),d=localFacts(chosen);
    return e.weights[3]===lab.weights[3]*([d.incoming,d.unsold].filter(v=>v!=null).length/2)
      && e.weights.reduce((s,v)=>s+v,0)===e.den && e.den>=75
  }));
  assert.equal(hits('stats')+hits('atlas')+hits('peers')+hits('context'),0);
  await click('.valueHero button');await wait('.priceOut');
  const lightweight=await p.evaluate(()=>JSON.stringify(all.map(a=>pinSummary(a))));
  await click('[data-out-rank]');await wait('.placeBtn');assert.equal(hits('stats'),1);
  assert.equal(await p.evaluate(()=>league.band),84);
  assert.ok(await p.evaluate(s=>JSON.stringify(all.map(a=>pinSummary(a)))===s,lightweight));
  await click('#nav [data-do=map]');await wait('.priceOut');
  await click('.outLinks [data-do=research]');await wait('.research .factRow');await fit();await shot('value');
  assert.equal(await p.locator('.valueSummary').innerText(),local);
  await click('.valueSummary [data-potential]');await wait('.lab .placeBtn');
  assert.equal(await p.evaluate(()=>lab.sort),'potential');
  await click('#nav [data-do=map]');await wait('.valueHero');
  assert.equal(await p.locator('.valueSummary').innerText(),local);
  await click('.subtabs [data-do=estimate]');await wait('.priceOut');
  for(const width of [320,390,768,1360]){
    await p.setViewportSize({width,height:width===320?568:844});
    await p.waitForTimeout(260);await fit();await shot('screen'+width);
  }
  await p.goto('about:blank');
  await p.goto(url+'#apt=41590-2063&area=84&outlook=24');await wait('.priceOut');await fit();
  assert.equal(await p.evaluate(()=>state.horizon),2);
  await shot('desktop');
  await p.evaluate(()=>{const rows=outlookData().pred;const a=all.find(a=>!rows[a.id]&&a[10]);return selectApt(a,false,false,null,'estimate')});
  await wait('.insufficient');await fit();
  assert.equal(await p.locator('.priceOut').count(),0);
  await p.fill('#manualPrice','70000');assert.match(await p.locator('#trial').innerText(),/7.00억/);
  assert.ok(await p.evaluate(()=>historicalChecks(chosen,[],1).length===0));
  await p.goto('about:blank');
  let abort=true;
  await p.route('**/data/outlook.js*',r=>{if(abort){abort=false;return r.abort()}return r.continue()});
  await p.goto(url+'#apt=11710-6346&area=84&research=1');
  await click('#detail [data-do=retryAnalysis]');await wait('.valueHero');await fit();
  await click('.subtabs [data-do=estimate]');await wait('.priceOut');
  assert.ok(await p.evaluate(()=>{
    const sample=sampleMonths(records[0].filter(t=>area(t[1])===84)),cut=sample.length-12;
    const section=outlookData().audit[chosen[0]].history.find(v=>v[0]===meta.months[cut-1]);
    const past=replayBase(sample,cut,section,1);
    for(let m=cut;m<sample.length;m++)sample[m]=[1,1,1];
    return !!past&&replayBase(sample,cut,section,1).mid===past.mid
  }));
  assert.deepEqual(errors,[]);
  console.log('forecast, periods, history, local peers, compact vs full map, insufficient trades OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
