// node tests/parallel.cjs ../before dist
// HTTP/2 loopback only. No external targets, assets, map tiles or API calls.
// Simulate the mobile shell dependency, then a revisit after a price-only update.
// The separate stream/revisit tests exercise the actual browser/cache behavior.
const fs=require('node:fs'),path=require('node:path'),http2=require('node:http2');
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const roots=process.argv.slice(2).map(p=>fs.realpathSync(p));
assert.equal(roots.length,2,'Expected two local release directories');
const files=['index.html','assets/app.js','assets/boda.svg','data/locations.bin','data/catalog.bin'];
const releases=roots.map(root=>files.map(id=>{
  const file=fs.realpathSync(path.join(root,id));
  assert.ok(file.startsWith(root+path.sep));
  return fs.readFileSync(file)
}));
const staged=releases.map(r=>r[0].includes('window.bodaShellReady'));
const server=http2.createServer();
server.on('stream',(stream,h)=>{
  const m=/^\/([01])\/([0-4])$/.exec(h[':path']);
  if(!m){stream.respond({':status':404});return stream.end()}
  const buf=releases[m[1]][m[2]];
  stream.respond({':status':200,'content-length':buf.length});stream.end(buf)
});
async function wave(version,mode,count){
  const start=performance.now(),base='http://127.0.0.1:'+server.address().port;
  const times=await Promise.all(Array.from({length:count},async()=>{
    const client=http2.connect(base);
    const read=i=>new Promise((resolve,reject)=>{
      const req=client.request({':path':'/'+version+'/'+i});
      let bytes=0,ok=false;
      req.on('response',h=>ok=h[':status']===200);
      req.on('data',v=>bytes+=v.length);
      req.on('error',reject);
      req.setTimeout(30000,()=>req.destroy(Error('Incomplete transfer')));
      req.on('end',()=>ok&&bytes===releases[version][i].length?resolve():reject(Error('Invalid response')));
      req.end()
    });
    try{
      await read(0);
      if(mode==='prices')await read(4);
      else if(mode==='first'){
        const shell=read(1);
        await Promise.all([shell,read(2),read(3),staged[version]?shell.then(()=>read(4)):read(4)])
      }
      return performance.now()-start
    }finally{client.close()}
  }));
  times.sort((a,b)=>a-b);
  return Math.round(times[Math.ceil(count*.95)-1])
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    for(const i of [0,1])await wave(i,'first',5);
    for(const mode of ['first','prices','same']){
      const samples=[[],[]];
      for(let run=0;run<4;run++)for(const i of [0,1,1,0])samples[i].push(await wave(i,mode,100));
      for(const [i,ms] of samples.entries()){
        const sorted=[...ms].sort((a,b)=>a-b);
        console.log(JSON.stringify({mode,version:i,users:100,ms,medianP95:(sorted[3]+sorted[4])/2}))
      }
    }
  }finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
