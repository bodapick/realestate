// Only loopback. Exercise real browser caching without Playwright request interception.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const http=require('node:http'),assert=require('node:assert/strict');
const root=fs.realpathSync(process.argv[2]||'dist');
const hits=[],types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.bin':'application/octet-stream'};
let mode='first';
const server=http.createServer((req,res)=>{
  const id=req.url.split('?')[0].slice(1)||'index.html',type=types[path.extname(id)];
  if(!type||id.includes('..')||!/^[a-zA-Z0-9_./-]+$/.test(id))return res.writeHead(404).end();
  const file=path.join(root,id);
  if(!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep))return res.writeHead(404).end();
  let data=fs.readFileSync(file);
  if(id==='index.html'){
    let page=data.toString();
    // Simulate a new price file with identical geographic rows.
    if(mode==='prices')page=page.replace(/"catalogBinary":"\w+"/,'"catalogBinary":"new"');
    if(mode==='bad')page=page.replace(/"locations":"\w+"/,'"locations":"bad"');
    if(mode==='fallback')page=page.replace(/"shell":"[a-f0-9]+"/,'"shell":"fallback"');
    data=Buffer.from(page)
  }
  if(mode==='bad'&&id==='data/locations.bin')data[12]^=1;
  if(mode==='fallback'&&id==='assets/app.js')data[15]^=1;
  hits.push([id,data.length]);
  res.writeHead(200,{'Content-Type':type,'Content-Length':data.length,'Cache-Control':id==='index.html'?'no-store':id.endsWith('.bin')?'max-age=0':'max-age=600',
    'Content-Security-Policy':"connect-src 'self'; img-src 'self' data: blob:; font-src 'self'"});res.end(data)
});
(async()=>{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const b=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
  try{
    const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true}),errors=[];
    const base='http://127.0.0.1:'+server.address().port+'/';
    let expected;
    for(const kind of ['first','same','prices','bad','fallback']){
      const p=await ctx.newPage();mode=kind;hits.length=0;
      p.on('pageerror',err=>errors.push(err.message));
      await p.goto(base+'?test='+kind,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>typeof all!=='undefined'&&!firstView&&all?.length>40000);
      const sample=await p.evaluate(()=>[all.length,byKey.get('11710-6346').slice(2,10),browse.rows.length]);
      if(!expected)expected=sample;
      assert.deepEqual(sample,expected);
      assert.equal(hits.some(([id])=>id==='assets/app.js'),['first','fallback'].includes(kind));
      assert.equal(hits.some(([id])=>id==='boda.bundle.js'),kind==='fallback');
      const count=k=>hits.filter(([id])=>id==='data/'+k).length;
      console.log(kind,JSON.stringify(hits));
      assert.equal(count('locations.bin'),+(kind==='first'||kind==='bad'));
      assert.equal(count('catalog.bin'),+(kind==='first'||kind==='prices'));
      assert.equal(count('catalog.js'),+(kind==='bad'));
      await p.close()
    }
    assert.deepEqual(errors,[])
  }finally{await b.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
