// Confirm that the HTTP snapshot, size shards and provisional district detail
// agree with the original offline file. No requests leave this test.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=fs.realpathSync(process.argv[2]||'dist'),origin='https://snapshot.invalid/';
(async()=>{
 const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
   const url=r.request().url();
   if(!url.startsWith(origin))return r.abort();
   const file=path.join(root,new URL(url).pathname);
   if(!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep))return r.abort();
   return r.fulfill({path:file})
  });
  await p.goto(origin+'index.html');await p.waitForSelector('.homeRow');await p.waitForFunction(()=>all.length>40000);
  const raw=fs.readFileSync(path.join(root,'data/catalog.js'),'utf8').split("'").at(-2);
  const result=await p.evaluate(async raw=>{
   const src=await unpack(raw),cities={},expected=new Map();
   const match=(a,b,key)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Mismatch '+key)};
   if(!meta.units?.[1]?.['41590-47']||!meta.annual||meta.feed?.data||meta.feed?.expired)throw Error('Full feed on startup');
   for(const [i,a] of src.names.entries()){
    const key=cityKey(a);
    cities[key]=(cities[key]||0)+(a[10]?.[3]||0);
    for(const t of [0,1]){
     const fresh=src.feed?.data[i]?.[t]||[],expired=src.feed?.expired?.[i]?.[t]||{};
     const count=(a[t+10]?.[3]||0)+fresh.length-Object.values(expired).reduce((s,x)=>s+x,0);
     if(fresh.length||a[t+10])a[t+10]=[...(fresh[0]||a[t+10]).slice(0,3),count];
     for(const b of new Set([...Object.keys(expired).map(Number),...fresh.map(x=>area(x[1]))])){
      const items=fresh.filter(x=>area(x[1])===b);
      expected.set([i,t,b],[items.length-(expired[b]||0),...(items[0]?.slice(0,3)||[])])
     }
    }
    match(a,all[i],i)
   }
   match(cities,lab.cities,'totals');
   match(meta.idx,src.idx.map(row=>[...row.slice(0,3),row[3].slice(-5),row[4].slice(-5)]),'4-week indices');
   await needData(['series']);match(meta.idx,src.idx,'full weekly price history');
   const wait=async fn=>{
    for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,50))}
    throw Error('Missing shard')
   };
   for(const b of [59,84]){
    requestBand(b);await wait(()=>bandRows.has(b));
    for(const a of all)for(const t of [0,1])match(latestBand(a,t,b),bandRows.get(b).latest[2*a.id+t],a.id);
    for(const [[i,t,band],entry] of expected)if(band===b)match(latestBand(all[i],t,b),entry,i)
   }
   for(const code of new Set([chosen[0],byKey.get('41590-2063')[0]])){
    await requestArea(code);
    for(const a of byDistrict.get(code))for(const t of [0,1])match(newRows(a,t),src.feed?.data[a.id]?.[t]||[],a.id)
   }
   needData(['stats']);await wait(()=>byBand);
   for(const [[i,t,b],entry] of expected)match(latestBand(all[i],t,b),entry,i);
   return [all.length,expected.size]
  },raw);
  console.log('Catalog and size updates',result);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
