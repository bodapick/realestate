// Loopback only. Observe the actual initial requests once, then replay their response
// bodies locally. No external tiles, APIs, DNS, or user-provided target hosts.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks'),{chromium}=require('playwright');
const root=fs.realpathSync(process.argv[2]||'dist'),cache=new Map();
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.bin':'application/octet-stream'};
const server=http.createServer((req,res)=>{
  const id=req.url.split('?')[0].slice(1)||'index.html';
  if(!/^[A-Za-z0-9_.\/-]+$/.test(id)||id.includes('..')||!types[path.extname(id)]){
    res.writeHead(404).end();return
  }
  if(!cache.has(id)){
    const file=path.join(root,id);
    if(!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep)){res.writeHead(404).end();return}
    cache.set(id,fs.readFileSync(file))
  }
  const buf=cache.get(id);
  res.writeHead(200,{'Content-Type':types[path.extname(id)],'Content-Length':buf.length});res.end(buf)
});
// A wave can take >20s on slow loopback connections. Keep idle pooled
// sockets alive between file batches without changing the in-flight timeout.
server.keepAliveTimeout=30000;
const agent=new http.Agent({keepAlive:true,maxSockets:120,maxFreeSockets:32});
let port;
async function pageLoad(origin,failBinary=false){
  const b=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
  try{
    const page=await b.newPage({viewport:{width:390,height:844},isMobile:true,locale:'ko-KR'}),errors=[],files=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const url=r.request().url();
      if(!url.startsWith(origin)||failBinary&&url.includes('catalog.bin'))return r.abort();
      files.add(url.slice(origin.length-1).split('?')[0]);
      return r.continue()
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('.homeRow');
    await page.waitForFunction(()=>all.length>40000);
    assert.deepEqual(errors,[]);
    assert.match(await page.locator('#browse h1').textContent(),/지도 안 아파트/);
    assert.ok(files.has(failBinary?'/data/catalog.js':'/data/catalog.bin'));
    if(!failBinary)assert.ok(!files.has('/data/catalog.js'));
    const initial=[...files];
    assert.ok(!initial.some(u=>/data\/\d{5}\.js/.test(u)));
    await page.evaluate(()=>openFromMap(byKey.get('11710-6346')));
    await page.waitForSelector('#detail tr td');
    assert.equal(await page.locator('#detail h1').textContent(),'잠실엘스');
    const stats=await page.evaluate(()=>[all.length,chosen[2],locationGrade(chosen).total]);
    if(!failBinary){
      await page.locator('#detail [data-reach=quick]').click();
      await page.waitForSelector('.rService');
      const area=await page.evaluate(()=>reach.rows.length);
      const tiles=[...files].filter(v=>v.startsWith('/data/shops/'));
      console.log('Initial shop area',{area,tiles:tiles.length,bytes:tiles.reduce((s,f)=>s+cache.get(f.slice(1)).length,0)});
      assert.ok(tiles.length>0&&tiles.length<=4&&area>0)
    }
    return {initial,stats}
  }finally{await b.close()}
}
function fetchFile(key){
  return new Promise((resolve,reject)=>{
    const req=http.get({host:'127.0.0.1',port,path:key,agent},r=>{
      let n=0;
      r.on('data',buf=>n+=buf.length);
      r.on('error',reject);
      r.on('end',()=>{
        if(r.statusCode!==200||n!==cache.get(key.slice(1)||'index.html').length)return reject(Error('Incomplete response'));
        resolve(n)
      })
    });
    req.on('error',reject);req.setTimeout(8000,()=>req.destroy(Error('timeout')))
  })
}
async function wave(users,files){
  const t0=performance.now();
  const results=await Promise.allSettled(Array.from({length:users},async()=>{
    let bytes=await fetchFile('/');
    for(let k=0;k<files.length;k+=4){
      const sizes=await Promise.all(files.slice(k,k+4).map(fetchFile));
      bytes+=sizes.reduce((x,y)=>x+y,0)
    }
    return [performance.now()-t0,bytes]
  }));
  for(const r of results)if(r.status==='rejected')console.error('Request failed',r.reason.message);
  const ok=results.filter(o=>o.status==='fulfilled').map(o=>o.value).sort((x,y)=>x[0]-y[0]);
  const p=q=>Math.round(ok[Math.ceil(q*ok.length)-1]?.[0]);
  console.log(JSON.stringify({users,ok:ok.length,errors:users-ok.length,files:1+files.length,bytesPerUser:ok[0]?.[1],p50ms:p(.5),p95ms:p(.95),maxms:p(1)}));
  assert.equal(ok.length,users)
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    port=server.address().port;
    const origin='http://127.0.0.1:'+port+'/';
    const {initial,stats}=await pageLoad(origin);
    assert.deepEqual(stats,(await pageLoad(origin,true)).stats);
    console.log('Catalog and fallback agree',stats,initial);
    const files=initial.filter(k=>k!=='/');
    for(const n of [10,25,50,100]){
      await wave(n,files);
      await new Promise(resolve=>setTimeout(resolve,650))
    }
  }finally{agent.destroy();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
