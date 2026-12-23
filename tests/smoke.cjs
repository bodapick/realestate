// Run against a built release or the deployed directory. No API key needed.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const base=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ko-KR'}),errors=[],requests=[];
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack.slice(0,480))});
  p.on('request',r=>requests.push(r.url().split('?')[0]));
  p.setDefaultTimeout(30000);
  const wait=s=>p.waitForSelector(s),click=s=>p.locator(s).first().click(),hits=k=>requests.filter(x=>x.endsWith('/data/'+k+'.js')).length;
  const nav=key=>click('#nav [data-do="'+key+'"]');
  const shot=async tag=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'smoke-'+tag+'.png')})};
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>['body','#workspace','#detail','#filters','#scope','#dashboard','#nav','#display'].filter(k=>{const el=document.querySelector(k);return el.clientWidth>0&&el.scrollWidth>el.clientWidth+2})),[]);
  await p.goto(base+'#apt=11710-6346');await wait('#detail tr td');
  for(const [width,height] of [[320,568],[360,740],[390,844],[430,932],[768,1024],[1360,880],[390,844]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(250);await shot(width);
   await fit();
   if(width<=600){
    const bounds=await p.locator('.dealTop .value').first().boundingBox();
    assert.ok(bounds.y+bounds.height<=height,'latest price out of view '+width);
    await click('[data-layout=map]');await wait('#map');assert.equal(await p.locator('#detail').isVisible(),false);
    await click('[data-layout=detail]');await wait('#detail');assert.equal(await p.locator('#map').isVisible(),false);
    await click('[data-layout=both]');await wait('#map');
   }
   console.log('layout',width,height)
  }
  const card=()=>p.evaluate(()=>[document.querySelector('.previewF')?.textContent,locationGrade(chosen)?.total,document.querySelector('#detail .rSmall')?.textContent]);
  const before=await card();
  assert.ok(before[0]&&before[1]>0);console.log('summary',before);
  await click('[data-do=info]');await wait('.dataDates');
  if(await p.evaluate(()=>!!window.bodaVersions?.dates?.checked?.shops)){
    const txt=await p.locator('.dataDates').innerText();
    assert.equal((txt.match(/미확인|반영 대기|[0-9]{2}\.[0-9]{2} 확인/g)||[]).length>=2,true)
  }
  await shot('dates');await click('[data-do=close]');
  await click('[data-do=grade]');await wait('meter');await click('[data-do=close]');
  await nav('market');await wait('#dashboard h1');await fit();await nav('map');
  for(const key of ['lookup','linked','stats','atlas','peers','context','stores','network','stops','noticePoints'])assert.equal(hits(key),0,key);
  await p.fill('#query','병점역');await wait('#results [data-rplace]');await p.press('#query','Escape');
  await click('#commerce [data-reach=apply]');await wait('.rApply');await fit();
  assert.equal(hits('linked'),1);assert.equal(hits('atlas')+hits('stats'),0);
  await click('#scope [data-reach=reset]');
  await click('#detail [data-reach=quick]');await wait('.rService');await fit();
  assert.equal(hits('stores'),1);assert.equal(hits('atlas')+hits('context')+hits('stats'),0);
  await click('#scope [data-reach=reset]');
  await click('#detail [data-do=estimate]');await wait('.fan');await fit();
  await click('#detail [data-do=actual]');await wait('#detail .value');
  assert.equal(hits('stats'),0);assert.equal(hits('outlook'),1);assert.deepEqual(await card(),before);
  await nav('rank');await wait('.placeBtn');await shot('rank');await fit();
  await nav('future');await wait('.placeBtn');await fit();
  await nav('value');await wait('.lab .placeLine');await fit();
  await click('[data-vtab=potential]');await fit();await shot('value');await nav('map');
  assert.deepEqual(await card(),before);
  await click('#detail [data-do=research]');await wait('.factRow');await fit();
  await click('#detail [data-do=actual]');await click('#detail [data-do=addCurrent]');await wait('.scrollTable');await click('[data-do=close]');
  await click('#filters [data-type="1"]');await wait('.dealTop');assert.match(await p.locator('.dealTop [aria-pressed=true]').innerText(),/전세/);
  await p.fill('#query','병점노을로 31');await wait('[data-apt]');await click('#results [data-apt]');
  await p.waitForFunction(()=>!!records&&chosen[3].includes('병점역아이파크캐슬'));
  for(const key of ['lookup','linked','stats','atlas','peers','context','stores','noticePoints'])assert.equal(hits(key),1,key);
  assert.ok(!requests.some(s=>s.includes('workers.dev/v1/')));
  assert.deepEqual(errors,[]);console.log('screens, search, dates, summary, lazy loading, comparison OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
