// Mobile detail and national finder must resolve identical fractional net areas.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
  try{
    const p=await browser.newPage({viewport:{width:360,height:800},locale:'ko-KR',isMobile:true,hasTouch:true});
    const errors=[],requests=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>requests.push(r.url()));
    p.setDefaultTimeout(18000);
    await p.goto(process.argv[2]+'#apt=11710-6346&area=84',{waitUntil:'domcontentloaded'});
    await p.waitForSelector('.deals tbody');
    assert.ok(!requests.some(u=>/fitSale|fitRent|hub\.go\.kr|data\.go\.kr/.test(u)));
    await p.locator('#detail .unitHelp').first().click();
    await p.waitForSelector('#popup[open] tbody');
    const table=await p.locator('#popbody tbody').innerText();
    assert.match(table,/대장 산출/);
    assert.match(await p.locator('#popbody').innerText(),/건축물대장 20\d\d\.\d\d/);
    assert.ok(await p.evaluate(()=>['#popbody','#detail','#popup'].every(sel=>{
      const el=document.querySelector(sel);return el.scrollWidth<=el.clientWidth+2
    })));
    await p.click('#pophead button');
    const n=await p.evaluate(async()=>{
      let matches=0;
      for(const k of ['fitSale','fitRent']){
        const {rows}=await getFit(k);
        for(const row of rows){
          if(row[0]!==chosen.id)continue;
          const local=unitInfo(chosen,row[2]),search=unitInfo([null,null,chosen[2]],row[2],false,row.ledger);
          if(local.label!==search.label||local.matches?.[0][3]!==search.matches?.[0][3]||local.matches?.[0][1]!==search.matches?.[0][1])throw Error('Detail differs from '+k);
          if(local.ledger)matches++
        }
      }
      return matches
    });
    assert.ok(n>0);
    console.log('Ledger, mobile guide and finder agree',n);
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
