// Deliver only the first viewport over loopback. Hold back all national data
// until a real user interaction, then verify the action and the final results.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),zlib=require('node:zlib');
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=fs.realpathSync(process.argv[2]||'dist');
const raw=zlib.gunzipSync(fs.readFileSync(path.join(root,'data/catalog.bin')));
const cut=raw.readUInt32LE(0)+8+65536;
let release;
const server=http.createServer((req,res)=>{
  const file=req.url.split('?')[0].slice(1)||'index.html';
  if(file.includes('..')||!/^[\w./-]+$/.test(file)||!fs.existsSync(path.join(root,file)))return res.writeHead(404).end();
  if(file==='data/catalog.bin'){
    const stream=zlib.createGzip();
    res.writeHead(200,{'Content-Type':'application/octet-stream'});
    stream.pipe(res);stream.write(raw.subarray(0,cut));stream.flush();
    release=()=>stream.end(raw.subarray(cut));return
  }
  res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript'})[path.extname(file)]||'image/svg+xml'});
  fs.createReadStream(path.join(root,file)).pipe(res)
});
(async()=>{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const host='http://127.0.0.1:'+server.address().port+'/';
  const b=await chromium.launch({channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
  try{
    for(const action of ['list','wide','pin','apt','match','search','filter']){
      const p=await b.newPage({viewport:action==='wide'?{width:540,height:1060}:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ko-KR'});
      p.setDefaultTimeout(11000);
      const errors=[];
      p.on('pageerror',err=>errors.push(err.message));
      await p.route('**/*',r=>r.request().url().startsWith(host)?r.continue():r.abort());
      await p.goto(host,{waitUntil:'domcontentloaded'});
      await p.waitForSelector('.homeRow');
      const compare=()=>p.evaluate(()=>browse.rows.map(({a,r})=>[a.id,a[3],...r]));
      const early=await compare();
      assert.ok(early.length>1&&await p.evaluate(()=>!!firstView));
      assert.equal(await p.locator('.homeRow').count(),Math.min(early.length,8));
      if(['list','wide','pin'].includes(action))await p.evaluate(()=>{window.originalTag=document.querySelector('[data-price-id]')});
      if(action==='apt')await p.locator('.homeRow').first().click();
      if(action==='match')await p.click('nav [data-do=match]');
      if(action==='search')await p.fill('#query','병점역아이파크캐슬');
      if(action==='filter')await p.selectOption('[data-filter=budget]','3');
      release();
      await p.waitForFunction(()=>!firstView&&all.length>40000);
      if(['list','wide','pin'].includes(action)){
        assert.deepEqual(await compare(),early);
        assert.equal(await p.evaluate(()=>!!originalTag&&originalTag.isConnected),true);
        assert.equal(await p.evaluate(()=>browse.rows.every(({a})=>a===all[a.id])),true);
        assert.equal(await p.locator('.homeRow').count(),Math.min(early.length,40))
      }
      if(action==='pin'){
        await p.evaluate(()=>originalTag.click());
        await p.waitForSelector('.deals');
        assert.equal(await p.evaluate(()=>chosen===all[Number(originalTag.dataset.priceId)]),true)
      }
      if(action==='apt'){await p.waitForSelector('.deals');assert.equal(await p.locator('#detail h1').innerText(),early[0][1])}
      if(action==='match')await p.waitForSelector('#matchForm');
      if(action==='search')await p.waitForSelector('#results [data-apt]');
      if(action==='filter')assert.equal(await p.evaluate(()=>state.budget),3);
      assert.deepEqual(errors,[]);
      await p.close();console.log('Slow mobile',action,'OK')
    }
  }finally{await b.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
