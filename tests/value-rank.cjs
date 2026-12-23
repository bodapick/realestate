// Run against the packaged site or GitHub Pages. Verify presets with the displayed inputs.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const root=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  for(const width of [1360,390]){
   const p=await browser.newPage({viewport:{width,height:width===1360?930:844},locale:'ko-KR',isMobile:width===390,hasTouch:width===390});
   const errors=[];p.on('pageerror',e=>{console.log(e.stack.slice(0,350));errors.push(e.message)});
   p.setDefaultTimeout(35000);
   const fit=async()=>assert.deepEqual(await p.evaluate(()=>['body','#dashboard','.lab','.scoreProof','.leagueList','.valueCriteria'].filter(k=>{
     const el=document.querySelector(k);return el&&el.scrollWidth>el.clientWidth+2
   })),[]);
   const shot=async name=>{if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,name+width+'.png')})};
   await p.goto(root+'#value=potential',{waitUntil:'domcontentloaded'});
   await p.waitForSelector('.valueCriteria [data-value-preset="0"][aria-pressed=true]');
   const describe=()=>p.evaluate(()=>{
    const hw=v=>cityKey(v.a)==='경기 화성시',list=lab.rows;
    return {total:list.length,city:list.filter(hw).length,top:[10,30,100].map(n=>list.slice(0,n).filter(hw).length),
     example:list.slice(0,3).map(({a,value})=>[a[3],value]),snapshot:meta.months.at(-1)}
   });
   console.log(width,'default',await describe());
   const ids=await p.evaluate(()=>lab.rows.map(({a})=>a.id).sort((a,b)=>a-b));
   assert.ok(await p.evaluate(()=>lab.rows.length>0&&lab.rows.every(({e,d,value,r},i,list)=>{
    const expected=.71*(.8*e.price+.2*100*r[7][0]/(r[7][0]+10))+.29*d.location;
    return Math.abs(expected-e.raw)<1e-8&&(!i||list[i-1].value>=value)
   })));
   await fit();await shot('national');
   await p.locator('.scoreProof>summary').first().click();await fit();
   await p.click('.scoreProof .cutReview>summary');await fit();
   const count=await p.locator('.scoreProof .cutReview tbody tr').count();
   assert.ok(count>=3);await shot('proof');
   await p.locator('.scoreProof>summary').first().click();
   await p.click('[data-value-preset="1"]');
   assert.deepEqual(await p.evaluate(()=>lab.weights),[50,20,12,12,6]);
   assert.deepEqual(await p.evaluate(()=>lab.rows.map(({a})=>a.id).sort((a,b)=>a-b)),ids);
   console.log(width,'previous',await describe());await fit();
   await p.click('[data-value-preset="0"]');
   await p.selectOption('#rankRegion','경기');await p.selectOption('#rankDistrict','41595');
   assert.ok(await p.evaluate(()=>lab.rows.length>0&&lab.rows.every(({a})=>a[0]==='41595')));
   const chosenScore=await p.evaluate(()=>lab.rows[0].value);
   await p.click('[data-vrow="0"]');await p.waitForSelector('.valueHero');
   assert.equal(Number(await p.locator('.valueHero strong').first().innerText()),chosenScore);
   assert.deepEqual(errors,[]);await p.close();
  }
  console.log('National comparison, mobile, district drill-down and score checks OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
