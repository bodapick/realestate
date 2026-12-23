'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const root=process.argv[2]||pathToFileURL(path.resolve('dist/index.html')).href;
const cases=[
 ['37.48966,127.121694','한신1','서울특별시 송파구 가락동 102','hanshin'],
 ['37.214411,127.046024','안화동마을우남퍼스트빌','경기도 화성시 병점구 병점동 847','byeongjeom']
];
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BODA_BROWSER||(process.platform==='win32'?'msedge':undefined)});
 try{
  const errors=[];
  for(const [coords,name,address,file] of cases){
   const p=await browser.newPage({viewport:{width:1360,height:860},locale:'ko-KR'});
   p.setDefaultTimeout(12000);
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,330))});
   await p.goto(root+'#map='+coords+',18&type=sale',{waitUntil:'domcontentloaded'});
   const pin=p.locator('.priceTag[aria-label^="'+name+' ·"]').first(),tip=p.locator('.aptTip');
   await pin.hover();
   await tip.waitFor();
   console.log(file,await tip.innerText());
   assert.equal(await tip.locator('strong').innerText(),name);
   assert.equal(await tip.locator('.aptAddress').innerText(),address);
   assert.match(await tip.innerText(),/전용 .+㎡/);
   await tip.locator('.aptTrend svg').waitFor();
   const card=await tip.boundingBox(),bounds=await p.locator('#map').boundingBox();
   assert.ok(card.x>=bounds.x&&card.x+card.width<=bounds.x+bounds.width&&card.y>=bounds.y&&card.y+card.height<=bounds.y+bounds.height);
   if(process.env.BODA_SCREENSHOTS){
    await p.waitForTimeout(650);
    await p.screenshot({path:path.join(process.env.BODA_SCREENSHOTS,'hover-'+file+'.png'),
     clip:{x:Math.round(card.x)-72,y:Math.round(card.y)-36,width:Math.round(card.width)+144,height:Math.round(card.height)+145}});
   }
   await p.mouse.move(10,10);
   await tip.waitFor({state:'detached'});
   if(file==='hanshin'){
    // Move the pin near the top left. The card should open below it, clear of the controls.
    await pin.evaluate(el=>{
     const pt=map.latLngToContainerPoint(all[el.dataset.priceId].slice(7,9));
     map.panBy(pt.subtract([85,207]),{animate:false});
    });
    await pin.hover();
    await p.waitForSelector('.aptTip.leaflet-tooltip-bottom');
    const edge=await tip.boundingBox();
    assert.ok(edge.x>=bounds.x&&edge.y>(await pin.boundingBox()).y);
   }
   await pin.click();
   await p.waitForSelector('.pricePair');
   await p.mouse.move(10,10);
   await p.locator('.house.selected').hover();
   await tip.locator('.aptTrend svg').waitFor();
   assert.equal(await tip.locator('.aptAddress').innerText(),address);
   await p.close();
  }
  for(const touch of [false,true]){
   const p=await browser.newPage({viewport:{width:touch?390:1360,height:844},hasTouch:touch,isMobile:touch,locale:'ko-KR'});
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(12000);
   await p.goto(root+'#map='+cases[0][0]+',18&type=rent',{waitUntil:'domcontentloaded'});
   const pin=p.locator('.priceTag[aria-label^="한신1 ·"]').first();
   if(touch){
    await pin.tap();
    await p.waitForSelector('.pricePair');
    assert.equal(await p.locator('.aptTip').count(),0);
   }else{
    await pin.hover();
    await p.waitForSelector('.aptTip .lease svg');
    assert.match(await p.locator('.aptAmount').first().innerText(),/전세/);
    assert.match(await p.evaluate(()=>scopeTip({d:100}).note),/거래 미확인/);
   }
   await p.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Apartment hover checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
