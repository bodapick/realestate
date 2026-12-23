// Run on built Pages or site/index.html. Compare the periods with actual contracts on this device.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const url=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  for(const width of [1360,390,320]){
   const m=width<600,errors=[];
   const p=await browser.newPage({viewport:{width,height:width===320?630:860},locale:'ko-KR',isMobile:m,hasTouch:m});
   p.on('pageerror',e=>{console.log(e.stack.slice(0,360));errors.push(e.message)});
   p.setDefaultTimeout(20000);
   const click=s=>p.locator(s).first().click();
   const shot=async f=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,f+width+'.png')})};
   await p.goto(url+'#apt=11710-89&type=sale',{waitUntil:'domcontentloaded'});
   await p.waitForSelector('.pricePair');
   const before=await p.evaluate(()=>{
    document.querySelector('#detail').scrollTop=85;
    return [chosen[2],location.hash,document.querySelector('#detail').scrollTop,map.getCenter().lng]
   });
   const box=await p.locator('#map').boundingBox();
   const x=box.x+.68*box.width,y=box.y+.61*box.height;
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-.46*box.width,y+8,{steps:16});await p.mouse.up();
   await p.waitForTimeout(650);
   const after=await p.evaluate(()=>[chosen[2],location.hash,document.querySelector('#detail').scrollTop,map.getCenter().lng]);
   assert.notEqual(before[3],after[3]);assert.deepEqual(before.slice(0,3),after.slice(0,3));
   assert.equal(await p.locator('#browse').isVisible(),false);
   if(!m){
    await shot('pan-detail');
    await p.mouse.wheel(0,188);await p.waitForTimeout(400);
    assert.ok(await p.evaluate(()=>!browse.active&&!!records&&chosen[2]==='11710-89'));
   }
   await click('#detail [data-do=listBack]');await p.waitForSelector('.homeRow');
   await click('#nav [data-do=rank]');await p.waitForSelector('.placeBtn');
   await p.selectOption('#rankRegion','경기');await click('[data-orderby=count]');
   assert.ok(await p.evaluate(()=>rollingPriceRanks()!==null&&lastLeague.length>0&&lastLeague.every(({a,r})=>r.slice(3,6).join()===a[10].slice(0,3).join())));
   console.log(width,await p.locator('.rankPeriod').innerText(),await p.locator('.placeBtn').first().innerText());
   await shot('ranks');
   for(const sort of ['date','ratio','gap','change','unit','median','latest','high']){
    await click('[data-orderby='+sort+']');
    assert.ok(await p.evaluate(s=>lastLeague.length>0&&lastLeague.every(({value},i,v)=>!i||(s==='gap'?value>=v[i-1].value:value<=v[i-1].value)),sort));
    if(sort==='date')await shot('order-date');
   }
   await click('[data-orderby=count]');
   await click('.rankLive');await p.waitForSelector('.rankLive[aria-pressed=false]');
   assert.ok(await p.evaluate(()=>!rollingPriceRanks()&&lastLeague.every(({r})=>r[3]<(Number(meta.months.at(-1))*100+32))));
   await click('.rankLive');await p.waitForSelector('.rankLive[aria-pressed=true]');
   await click('#dashboard [data-type="1"]');
   for(const slot of [6,7,8]){
    await click('[data-window="'+slot+'"]');
    assert.ok(await p.evaluate(k=>lastLeague.every(({a,r,v})=>v===r[k]&&r.slice(3,6).join()===a[11].slice(0,3).join()&&(k!==8||v[0]===a[11][3])),slot));
   }
   await click('[data-do=advancedRank]');await p.selectOption('#rankArea','84');
   assert.ok(await p.evaluate(()=>lastLeague.length>0&&lastLeague.every(({r})=>r[2]===84&&r[1]===1)));
   const selected=await p.evaluate(()=>lastLeague[0].r.slice(3,6));
   await click('.placeBtn');await p.waitForSelector('.pricePair');
   assert.deepEqual(await p.evaluate(()=>records[1].find(r=>area(r[1])===84).slice(0,3)),selected);
   assert.deepEqual(errors,[]);await p.close();
  }
  console.log('Map drag, list, provisional and closed rankings, dates, counts and area checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
