// Full data equivalence, isolated from public services. Use a built directory.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=fs.realpathSync(process.argv[2]),base='https://apartment.invalid/';
(async()=>{
 const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:900}});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  let fail=true;
  await p.route('**/*',route=>{
    const href=route.request().url();
    if(!href.startsWith(base))return route.abort();
    if(fail&&href.includes('/fitSale.js')){fail=false;return route.abort()}
    const file=path.join(root,new URL(href).pathname);
    if(!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep))return route.abort();
    return route.fulfill({path:file})
  });
  await p.goto(base+'index.html#match=1');
  await p.click('#mfProblem button');await p.waitForSelector('.mfCard');
  const results=await p.evaluate(async()=>{
    if(!meta.annual)throw Error('No packed catalog');
    const [places,buy,rent,ok]=await Promise.all([getFit('fitPlaces'),getFit('fitSale'),getFit('fitRent'),needData([...labFiles,'rolling'])]);
    if(!ok)throw Error('Missing validation data');
    const sample=[null,null,'41590-47'];
    if(!unitInfo(sample,59.56).known||unitInfo(sample,59.5601).known)throw Error('Wrong net area match');
    if(unitInfo(sample,59.56,false,99).matches[0][1]!==76.843)throw Error('Plan priority');
    const fake=[null,null,'none'];fake.card={ledger:[[59.56,77,10]]};
    if(!unitInfo(fake,59.56).ledger||unitInfo(fake,59.5601).known)throw Error('Wrong registry match');
    let known=0,ledger=0,ranges=0,est=0,values=0,count=0;
    const live=new Map();
    for(const row of rolling.rank)if(row[2]>=0&&row[7])live.set([row[0],row[1],row[2]].join(),row);
    for(const [t,{rows}] of [buy,rent].entries()){
      for(const r of rows){
        const [i,b,area,n,mid,day,last,change]=r,a=all[i],l=live.get([i,t,b].join());
        if(!l||l[4]!==area||l[3]!==day||l[5]!==last||l[7][0]!==n||l[7][1]!==mid||l[7][4]!==change)throw Error('Contract '+r.slice(0,3));
        const plan=unitInfo(a,area,false,r.ledger);
        if(plan.ledger){
          const [lo,hi]=Array.isArray(r.ledger)?r.ledger:[r.ledger];
          if(hi){
            if(lo>=hi||plan.high!==Math.round(hi*.3025)||plan.low!==Math.round(lo*.3025)||!plan.range)throw Error('Bad interval');
            ranges++
          }
          if(!(lo>area)||plan.matches[0][1]!==lo||plan.matches[0][3]!==hi)throw Error('Incorrect supply area');
          ledger++
        }
        if(plan.known)known++;else if(plan.label)est++;
        count++;
        if(t||r[8]==null||places.places[i]?.[0]==null)continue;
        const match=evaluation(a,getRow(i,b));
        if(match?.score==null||match.f.change!==r[8]/100||match.volume!==100*r[9]/(r[9]+10)||match.factors[1]!==places.places[i][0])throw Error('Value '+i+' '+b);
        values++
      }
    }
    if(live.size!==count)throw Error('Missing band');
    if(ranges<1000)throw Error('Missing intervals');
    return {count,known,ledger,ranges,est,values}
  });
  console.log('Matched all six-month contracts and value inputs',results);
  assert.ok(results.count>30000&&results.known>results.ledger&&results.ledger>10000&&results.values>1000);
  await p.selectOption('[name=province]','경기');await p.selectOption('[name=code]','41595');
  await p.check('[name=known]');await p.click('.mfAdvanced summary');await p.check('[name=verified]');await p.click('#matchForm [type=submit]');await p.waitForSelector('.mfCard');
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.mfPrice span:nth-child(2)')].every(x=>!x.innerText.includes('약 '))));
  assert.match(await p.locator('.mfCard').first().innerText(),/최근 거래 주택형 · 공급 [0-9.]+(?:~[0-9.]+)?㎡/);
  assert.deepEqual(errs,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
