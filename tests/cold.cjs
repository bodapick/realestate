// Compare two built artifacts in fresh browser contexts. Loopback only.
// node tests/cold.cjs ../previous-release dist
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const dirs=process.argv.slice(2).map(d=>fs.realpathSync(d)),cache=new Map();
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.bin':'application/octet-stream'};
const server=http.createServer((req,res)=>{
  const [_,index,...parts]=req.url.split('?')[0].split('/'),file=parts.join('/')||'index.html';
  const root=dirs[Number(index)],ext=path.extname(file);
  if(!root||!types[ext]||file.includes('..')||!/^[\w./-]+$/.test(file))return res.writeHead(404).end();
  const real=path.join(root,file);
  if(!cache.has(real)){
    if(!fs.existsSync(real)||!fs.realpathSync(real).startsWith(root+path.sep))return res.writeHead(404).end();
    const data=fs.readFileSync(real);
    cache.set(real,ext==='.bin'?data:zlib.gzipSync(data))
  }
  const body=cache.get(real);
  res.writeHead(200,{'Content-Security-Policy':"connect-src 'self'; img-src 'self' data: blob:; font-src 'self'",'Content-Type':types[ext],'Content-Length':body.length,'Content-Encoding':ext==='.bin'?'identity':'gzip'});
  res.end(body)
});
async function trial(browser,host,i){
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ko-KR'});
  try{
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    // Browser request interception buffers responses. Keep streaming intact
    // and block external maps at the loopback server's CSP boundary instead.
    await p.addInitScript(()=>{
      const mark=()=>{
        if(document.querySelector('#browse .homeRow')&&document.querySelector('.leaflet-marker-icon')){
          window.firstPins??=Math.round(performance.now());
          if(typeof all!=='undefined'&&all?.length>40000){window.wholeMarket=Math.round(performance.now());return}
        }
        requestAnimationFrame(mark)
      };
      requestAnimationFrame(mark)
    });
    const session=await p.context().newCDPSession(p);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:1250000,uploadThroughput:625000});
    await session.send('Emulation.setCPUThrottlingRate',{rate:3});
    await p.goto(host+i+'/',{waitUntil:'commit'});
    await p.waitForFunction(()=>!!window.wholeMarket);
    const m=await p.evaluate(host=>{
      const entries=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(host));
      return {ms:window.wholeMarket,first:window.firstPins,bytes:entries.reduce((s,e)=>s+e.encodedBodySize,0),count:entries.length,
        locations:entries.find(e=>e.name.includes('/locations.bin'))?.encodedBodySize,
        catalog:entries.find(e=>e.name.includes('/catalog.bin'))?.encodedBodySize,homes:all.length,rows:browse.rows.length}
    },host);
    assert.ok(m.first<=m.ms);
    assert.ok(m.catalog&&m.homes>40000&&m.rows>0);
    assert.deepEqual(errors,[]);
    return m
  }finally{await p.close()}
}
(async()=>{
  assert.ok(dirs.length);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const host='http://127.0.0.1:'+server.address().port+'/';
  const browser=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
  const runs=dirs.map(()=>[]);
  try{
    for(let n=0;n<5;n++)for(let k=0;k<dirs.length;k++){
      const i=n%2?dirs.length-1-k:k;
      const m=await trial(browser,host,i);
      runs[i].push(m);console.log(i,JSON.stringify(m))
    }
    for(const [i,rows] of runs.entries())console.log(i,'median',rows.map(x=>x.ms).sort((a,b)=>a-b)[2],'first',rows.map(x=>x.first).sort((a,b)=>a-b)[2])
  }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1})
