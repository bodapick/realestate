// Compare identical clean profiles. Count only the site's own responses, excluding third party map tiles.
const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const base=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
const prefix=process.argv[3]||'run';
(async()=>{
 const b=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  for(const width of (process.env.WIDTHS||'390,1360').split(',').map(Number)){
   const m=width<600,p=await b.newPage({viewport:{width,height:m?844:880},isMobile:m,hasTouch:m,locale:'ko-KR'});
   const errors=[],requests=[],directory=new URL('.',base).href;
   p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push(r.url()));
   p.setDefaultTimeout(60000);
   await p.addInitScript(()=>{
     const marks=window.openMeasures={tasks:[]};
     new PerformanceObserver(list=>list.getEntries().forEach(e=>marks.tasks.push(Math.round(e.duration)))).observe({type:'longtask',buffered:true});
     const sample=()=>{
       const now=Math.round(performance.now());
       if(document.querySelector('#query')?.getBoundingClientRect().width)marks.search??=now;
       if(document.querySelector('#browse h1'))marks.title??=now;
       if(document.querySelector('.leaflet-marker-icon'))marks.pins??=now;
       if(document.querySelector('#browse .homeRow'))marks.list??=now;
       if(!marks.list||!marks.pins)requestAnimationFrame(sample)
     };
     requestAnimationFrame(sample)
   });
   await p.goto(base,{waitUntil:'commit'});
   await p.waitForFunction(()=>!!openMeasures.list&&!!openMeasures.pins);
   await p.waitForFunction(()=>all.length>40000);
   await p.waitForLoadState('load',{timeout:30000}).catch(()=>{});
   await p.waitForTimeout(1500);
   const values=await p.evaluate(dir=>{
     const entries=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(dir));
     const sum=k=>entries.reduce((a,e)=>a+e[k],0);
     const {tasks,...ms}=openMeasures;
     return {ms,own:entries.length,encoded:sum('encodedBodySize'),raw:sum('decodedBodySize'),long:tasks.length,maxTask:Math.max(0,...tasks),downloads:entries.filter(e=>e.decodedBodySize>150000).map(e=>e.name.split('?')[0].split('/').pop()),title:document.querySelector('#browse h1').textContent}
   },directory);
   console.log(width,JSON.stringify(values),errors.slice(0,3));
   if(process.env.BODA_SCREENSHOTS)await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,prefix+width+'.png')});
   assert.deepEqual(errors,[]);
   assert.ok(!requests.some(s=>/data\/([0-9]{5}|homeFinder|fitSale|fitRent|fitPlaces|stats|forces|outlook|peers|atlas|context|linked|noticePoints|lookup|stores|network|stops)\.js/.test(s)),'unneeded download');
   if(base.startsWith('http')){
     assert.ok(values.raw>0&&values.raw<4500000,'startup budget');
     assert.ok(values.own<=14,'too many requests')
   }
   assert.ok(!requests.some(s=>s.includes('workers.dev/v1/')));
   await p.close()
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
