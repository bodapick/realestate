'use strict';
const shopsGlyph={
 cake:'M3 20h18v-9L4 14v6m-1-6L16 5l5 6M9 9V4m-2 1 2-3 2 3M4 17l17-3',
 glass:'M5 3h14l-2 9a5 5 0 0 1-10 0ZM6 8h12M12 17v5m-5 0h10',
 sport:'M2 10v4m3-8v12m3-9v6m0-3h8m0-3v6m3-9v12m3-8v4',
 paw:'M8 13q4-6 8 0 8 11-4 7-12 4-4-7M3 8a2 2 0 1 0 .01 0m6-5a2 2 0 1 0 .01 0m6 0a2 2 0 1 0 .01 0m6 5a2 2 0 1 0 .01 0',
 wash:'M4 2h16v20H4zM4 7h16m-13-2h2m3 5a4.5 4.5 0 1 0 .01 0M8 14q2-2 4 0t4 0',
 cut:'M6 3a3 3 0 1 0 .01 0M6 15a3 3 0 1 0 .01 0M8 8l13 13m-13-5L21 3',
 cup:'M4 7h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM17 8h2a3 3 0 0 1 0 6h-2M7 3v1m5-1v1M4 22h15',
 bag:'M4 8h16l1 13H3ZM8 9V6a4 4 0 1 1 8 0v3',
 cart:'M2 4h3l3 12h11l3-9H6M10 20h.3m7 0h.3',
 health:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
 pill:'M4 12 12 4a5.6 5.6 0 0 1 8 8l-8 8a5.6 5.6 0 0 1-8-8ZM8 8l8 8',
 book:'M12 7Q8 3 2 5v14q7-2 10 2 3-4 10-2V5Q16 3 12 7v14',
 eat:'M4 3v6q3 5 6 0V3M7 3v18M19 3q-6 4-5 11h5M19 3v18',
 bank:'M2 9 12 3l10 6ZM5 12v6m7-6v6m7-6v6M3 21h18',
 bus:'M5 19V7q0-4 4-4h6q4 0 4 4v12ZM5 11h14M8 15h.5m7 0h.5M7 19v2m10-2v2'
};
const storefront=[
 ['카페','#c66a27','cup'],['편의점','#008f83','bag'],['마트·식품','#16815b','cart'],['약국','#118960','pill'],['의원','#ce5264','health'],['병원','#c53c53','health'],['학원','#7861bb','book'],
 ['음식점','#dc562b','eat'],['빵·디저트','#b37323','cake'],['주점','#954584','glass'],['운동','#366cda','sport'],['반려동물','#ae6438','paw'],['세탁','#3187ba','wash'],['미용','#a3448f','cut'],['스터디카페','#5864ba','book']
];
function commerceStyle(k,s,z){
 const style=(i,r)=>[r,storefront[i][1],storefront[i][2]];
 if(['hospital','clinic','doctors','dentist'].includes(k))return style(4,k==='hospital'?4:8);
 if(k==='pharmacy')return style(3,7);
 if(k==='cafe'||k==='bakery'||k==='ice_cream')return style(0,7);
 if(k==='grocery'||s==='supermarket'||s==='convenience')return style(s==='convenience'?1:2,6);
 if(k==='shop'&&['department_store','mall','marketplace'].includes(s))return style(1,4);
 if(k==='bank')return [8,'#4473b6','bank'];
 if(k==='bus'&&z>=16)return [11,'#407bb1','bus'];
 if(['restaurant','fast_food','bar'].includes(k)&&z>=15)return [9,'#cb6a27','eat'];
 if(k==='shop'&&z>=16)return style(1,10)
}
const shops={active:false,category:-1,meal:-1,radius:500,data:null,index:null,layer:null,loading:false,error:false,visible:[],rows:[],anchor:null,requested:'',tiles:new Map(),pending:new Map()};
const storeIcon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+shopsGlyph[storefront[k][2]]+'"/></svg>';
const shopOrder=[7,0,8,1,2,3,4,5,6,14,10,11,12,13,9];
function shopFail(){shops.error=true;shops.loading=false;drawShops()}
function indexFailed(){
 shops.loading=false;
 if(reach.active&&reach.p){reach.p.error=true;renderScope()}
 if(shops.active)shopFail()
}
function requestStoreIndex(){
 if(shops.loading||shops.index)return;
 shops.loading=true;
 if(typeof storesPacked!=='undefined')return loadStores(storesPacked);
 const s=document.createElement('script');s.src=dataFile('stores');
 s.onerror=()=>{s.remove();indexFailed()};s.onload=()=>s.remove();document.body.append(s)
}
async function loadStores(b){
 try{shops.index=await unpack(b);shops.loading=false;requestStores();loadScope()}catch{indexFailed()}
}
function loadStoreTile(key,bytes){
 const pending=shops.pending.get(key);if(!pending)return;
 unpack(bytes).then(pending.resolve,pending.reject)
}
function tileRequest(key){
 if(shops.tiles.has(key))return Promise.resolve(shops.tiles.get(key));
 if(shops.pending.has(key))return shops.pending.get(key).promise;
 let resolve,reject;
 const promise=new Promise((ok,bad)=>{resolve=ok;reject=bad}).then(cells=>{
   shops.tiles.set(key,cells);
   if(shops.tiles.size>18)shops.tiles.delete(shops.tiles.keys().next().value);
   return cells
 }).finally(()=>shops.pending.delete(key));
 shops.pending.set(key,{promise,resolve,reject});
 if(typeof storesEmbedded!=='undefined'){loadStoreTile(key,storesEmbedded[key]);return promise}
 const s=document.createElement('script');
 s.src='data/shops/'+key+'.js?v='+shops.index.tiles[key];
 s.onerror=()=>{s.remove();reject(new Error('상권 자료를 불러오지 못했습니다.'))};
 s.onload=()=>s.remove();
 packQueue.push(()=>{document.body.appendChild(s);return promise});queueMicrotask(drainPacks);
 return promise
}
function requestStores(){
 if(!shops.active||!chosen)return;
 shops.error=false;
 if(!shops.index)return requestStoreIndex();
 const id=chosen[2];
 if(shops.data&&shops.requested===id){drawShops();return}
 shops.requested=id;shops.data=null;shops.loading=true;
 const y=chosen[7],x=chosen[8],keys=[],scale=shops.index.scale||2.5;
 for(let a=Math.floor((y-.011)*scale);a<=Math.floor((y+.011)*scale);a++)
   for(let b=Math.floor((x-.014)*scale);b<=Math.floor((x+.014)*scale);b++)
     if(shops.index.tiles[a+'-'+b])keys.push(a+'-'+b);
 Promise.all(keys.map(tileRequest)).then(blocks=>{
   if(shops.requested!==id)return;
   shops.data=Object.assign({},...blocks);shops.loading=false;drawShops()
 }).catch(()=>{if(shops.requested===id)shopFail()})
}
function centerShop(){
 const y=map.getSize().y;
 const z=shops.radius===500?(y<400?15:16):(y<400?14:15);
 const focus=map.project([chosen[7],chosen[8]],z);focus.y-=y<400?34:40;
 map.setView(map.unproject(focus,z),z,{animate:false});drawMarkers()
}
function showCommerce(){
 revealMap();
 pauseScope();
 closePop();layerMode='';shops.active=true;shops.category=-1;shops.meal=-1;shops.anchor=chosen.id;requestStores();
 centerShop()
}
function shopArea(){
 const y=chosen[7],x=chosen[8],rad=shops.radius,ans=[];
 for(let a=Math.floor((y-.011)*50);a<=Math.floor((y+.011)*50);a++){
   for(let b=Math.floor((x-.014)*50);b<=Math.floor((x+.014)*50);b++){
     for(const [dy,dx,k,n,sub,label,addr] of shops.data[a+'/'+b]||[]){
       const pos=[a/50+dy/1e5,b/50+dx/1e5],m=map.distance([y,x],pos);
       if(m<=rad)ans.push({pos,k,n,sub,label,addr,m:Math.round(m)})
     }
   }
 }
 return ans.sort((a,b)=>a.m-b.m)
}
function shopPopup(r){
 const query=(r.addr||region(chosen))+' '+r.n;
 const address=r.addr?'<small>'+esc(r.addr)+'</small>':'';
 return '<div class="storeCard"><strong>'+esc(r.n)+'</strong><div>'+esc(shops.index.labels[r.label])+' · '+measure(r.m)+'</div>'+address+'<a href="https://map.naver.com/p/search/'+encodeURIComponent(query)+'" target="_blank" rel="noopener">네이버 지도에서 확인 ↗</a></div>'
}
function shopChoices(){
 const counts=storefront.map(()=>0);
 for(const r of shops.rows)counts[r.k]++;
 return [-1,...shopOrder].map(i=>{
   const count=i<0?shops.rows.length:counts[i],active=shops.category===i;
   return '<button data-scat="'+i+'" aria-pressed="'+active+'" class="'+(active?'active':'')+'" '+(!count&&!active?'disabled':'')+'>'+(i<0?'전체':storeIcon(i)+storefront[i][0])+' <b>'+count+'</b></button>'
 }).join('')
}
function mealChoices(rows,sub){
 const types=shops.index.meals,counts=types.map(()=>0);
 for(const r of rows)counts[r.sub]++;
 return '<div class="mealStrip" aria-label="음식 종류">'+['전체',...types].map((name,j)=>{
    const count=j?counts[j-1]:rows.length,cur=sub===j-1;
    return '<button data-meal="'+(j-1)+'" aria-pressed="'+cur+'" class="'+(cur?'cur':'')+'" '+(!count&&!cur?'disabled':'')+'>'+name+' <b>'+count+'</b></button>'
 }).join('')+'</div>'
}
function shopMenu(){
 const date=shops.index.period;
 pop('주변 업종 선택','<p class="hint">'+esc(chosen[3])+' · 반경 '+measure(shops.radius)+'</p><div class="storeGrid">'+shopChoices()+'</div><p class="hint sourceNote">소상공인시장진흥공단 상가 자료 · '+date.slice(0,4)+'년 '+Number(date.slice(4))+'월 기준<br>음식점에서 한식, 분식, 치킨 등으로 좁혀 볼 수 있습니다.</p>')
}
function drawShops(){
 if(!map||!chosen)return;
 if(shops.layer)shops.layer.clearLayers();
 const panel=$('#commerce');panel.classList.toggle('expanded',shops.active);$('#canvas').classList.toggle('shopFocus',shops.active);
 if(!shops.active){
   panel.innerHTML=browse.active?nearbyOffers('overlay')+'<button data-do="viewServices" title="지도 중심 주변 시설">'+storeIcon(7)+' 주변 시설</button><button data-reach="pick">'+icon('pin',15)+'반경 검색</button><button data-do="viewTravel">길찾기</button>'+button('apply','청약'):
     '<button data-do="listBack">'+icon('back',15)+'지도 목록</button>'+button('pick','반경 검색')+button('apply','청약')+'<button class="shopTrigger" data-do="shopMap" title="단지 주변 상권">'+storeIcon(7)+' 상권</button>';return
 }
 if(!shops.layer)shops.layer=L.layerGroup().addTo(map);
 const close='<button class="shopClose" data-do="endShop" aria-label="상권 닫기">'+icon('x',17)+'</button>';
 if(!shops.data){panel.innerHTML='<div class="shopStrip">'+(shops.error?'<button data-do="shopMap">상권 자료 다시 받기</button>':'주변 가게를 찾는 중…')+close+'</div>';return}
 const rows=shops.rows=shopArea(),cat=shops.category,rad=shops.radius,origin=[chosen[7],chosen[8]];
 const filtered=rows.filter(r=>cat===-1||r.k===cat);
 const visible=shops.visible=filtered.filter(r=>cat!==7||shops.meal===-1||r.sub===shops.meal);
 const menu='<button data-do="shopMenu" class="shopMore" aria-label="업종 전체 보기" title="모든 업종 보기">'+'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1.5 1.5h5v5h-5z M9.5 1.5h5v5h-5z M1.5 9.5h5v5h-5z M9.5 9.5h5v5h-5z"/></svg>'+' 업종</button>';
 const strip='<div class="shopStrip"><div class="shopPills">'+shopChoices()+'</div>'+menu+close+'</div>';
 const focus=esc(chosen[9]===1||chosen.manual?chosen[3]:chosen[9]===2?chosen[4]+' 중심':meta.places[chosen[0]][1]+' 중심');
 const radius=[500,1000].map(m=>'<button data-srad="'+m+'" aria-pressed="'+(rad===m)+'" class="'+(rad===m?'cur':'')+'">'+(m===500?'500m':'1km')+'</button>').join('');
 panel.innerHTML=strip+(cat===7?mealChoices(filtered,shops.meal):'')+'<div class="shopMeta"><button data-do="backShop" class="origin">'+icon('focus',14)+focus+'</button>'+radius+'<button data-do="shopList">목록 '+visible.length+icon('next',13)+'</button></div>';
 for(const sel of panel.querySelectorAll('.shopPills .active,.mealStrip .cur'))sel.parentElement.scrollLeft=Math.max(0,sel.offsetLeft-sel.parentElement.clientWidth/2);
 L.circle(origin,{radius:rad,color:'#088a80',weight:2,opacity:.7,dashArray:'7 6',fillColor:'#26bca7',fillOpacity:.065,interactive:false}).addTo(shops.layer);
 L.marker(origin,{icon:L.divIcon({className:'bizCenter',iconSize:[28,28],iconAnchor:[14,14],html:miniHouse}),zIndexOffset:2500}).bindTooltip(esc(chosen[9]===1||chosen.manual?chosen[3]:'행정구역 중심')).addTo(shops.layer);
 const size=map.getSize(),mid=map.latLngToContainerPoint(origin),used=[{x:mid.x,y:mid.y,w:18}];
 let n=0,dots=0;
 for(const r of visible){
   const pt=map.latLngToContainerPoint(r.pos);
   if(pt.y<0||pt.y>size.y||pt.x<0||pt.x>size.x)continue;
   const [label,color]=storefront[r.k],abbr=r.n.length>10?r.n.slice(0,9)+'…':r.n;
   const w=(map.getZoom()>=16||(map.getZoom()>=15&&cat>=0)?Math.min(70,19+6*abbr.length):14);
   const occupied=used.some(v=>Math.abs(v.x-pt.x)<w+v.w+3&&Math.abs(v.y-pt.y)<31);
   if(occupied||n>90){
     if(++dots>290)continue;
     L.circleMarker(r.pos,{radius:3.8,weight:1,color:'white',fillColor:color,fillOpacity:.85}).bindPopup(shopPopup(r)).addTo(shops.layer);continue
   }
   n++;used.push({x:pt.x,y:pt.y,w});
   const ic=L.divIcon({className:'bizPoint',iconAnchor:[w,13],iconSize:[w*2,26],html:'<span style="--hue:'+color+'">'+storeIcon(r.k)+(w>14?'<b>'+esc(abbr)+'</b>':'')+'</span>'});
   L.marker(r.pos,{icon:ic,title:r.n,riseOnHover:true}).bindPopup(shopPopup(r)).addTo(shops.layer)
 }
}
function shopList(){
 const db=shops.index,cat=shops.category,sub=shops.meal;
 const title=cat<0?'주변 상권':cat===7&&sub>=0?db.meals[sub]:storefront[cat][0];
 const text=esc(chosen[9]===1||chosen.manual?chosen[3]+' 추정 위치':'행정구역 중심 · 단지 위치 미확인')+' · 반경 '+measure(shops.radius)+' · 직선거리 순';
 const source='소상공인시장진흥공단 · '+db.period.slice(0,4)+'.'+db.period.slice(-2)+' 기준. 실제 위치·영업 여부와 다를 수 있습니다. 배경지도 표시는 집계와 다를 수 있습니다.';
 pop(title+' '+num(shops.visible.length)+'곳','<p class="hint">'+text+'</p><input id="shopQuery" type="search" autocomplete="off" placeholder="상호명, 메뉴 분류 또는 도로명 검색" aria-label="주변 업소 검색"><p class="hint sourceNote">'+source+'</p><div id="storeResults"></div>');
 const field=$('#shopQuery'),result=$('#storeResults');
 function render(){
   const norm=s=>s.toLowerCase().replace(/\s+/g,'');
   const q=norm(field.value);
   const found=shops.visible.map((r,i)=>[r,i]).filter(([r])=>!q||norm([r.n,r.addr,db.labels[r.label],storefront[r.k][0],db.meals[r.sub]||''].join(' ')).includes(q));
   let start=0;
   result.innerHTML=q?'<p class="hint">검색 결과 '+num(found.length)+'곳</p>':'';
   if(!found.length){result.innerHTML='<p class="blank">조건에 맞는 업체가 없습니다.</p>';return}
   function more(){
     result.querySelector('.moreStores')?.remove();
     const chunk=found.slice(start,start+50);
     result.insertAdjacentHTML('beforeend',chunk.map(([r,i])=>'<button class="factLink resultStore" data-shop-index="'+i+'"><i style="color:'+storefront[r.k][1]+'">'+storeIcon(r.k)+'</i><span>'+esc(r.n)+'<small>'+esc(db.labels[r.label])+(r.addr?' · '+esc(r.addr):'')+'</small></span><b>'+measure(r.m)+'</b></button>').join(''));
     start+=chunk.length;
     if(start<found.length){const next=document.createElement('button');next.className='moreStores';next.textContent='더 보기 · '+num(found.length-start)+'곳 남음';next.onclick=more;result.append(next)}
   }
   more()
 }
 field.oninput=render;render()
}
Object.assign(commands,{shopMap:showCommerce,backShop:centerShop,shopList,shopMenu,endShop:()=>{shops.active=false;map.closePopup();center()}});
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el)return;
 const v=el.dataset;
 if(v.scat!=null){if(el.closest('.storeGrid'))closePop();shops.category=+v.scat;shops.meal=-1;map.closePopup();drawShops()}
 if(v.meal!=null){shops.meal=+v.meal;map.closePopup();drawShops()}
 if(v.srad){shops.radius=+v.srad;map.closePopup();centerShop()}
 if(v.shopIndex!=null){
   const r=shops.visible[+v.shopIndex];closePop();map.setView(r.pos,17,{animate:false});
   L.popup({autoPan:false,offset:[0,-14]}).setLatLng(r.pos).setContent(shopPopup(r)).openOn(map)
 }
});
