'use strict';
const shopsGlyph={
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
 ['카페','#c66a27','cup'],['편의점','#008f83','bag'],['마트·식품','#16815b','cart'],['약국','#118960','pill'],['의원','#ce5264','health'],['병원','#c53c53','health'],['학원','#7861bb','book']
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
const shops={active:false,category:-1,radius:500,data:null,layer:null,loading:false,error:false,visible:[],anchor:null};
const storeIcon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+shopsGlyph[storefront[k][2]]+'"/></svg>';
function shopFail(){shops.error=true;shops.loading=false;drawShops()}
async function loadStores(b){
 try{const db=await unpack(b);shops.data=db.cells;shops.loading=false;drawShops()}catch{shopFail()}
}
function requestStores(){
 if(shops.loading||shops.data)return;
 shops.error=false;shops.loading=true;
 if(typeof storesPacked!=='undefined'){loadStores(storesPacked);return}
 const s=document.createElement('script');s.src=dataFile('stores');s.onerror=shopFail;s.onload=()=>s.remove();document.body.appendChild(s)
}
function centerShop(){
 const y=map.getSize().y;
 const z=shops.radius===500?(y<400?15:16):(y<400?14:15);
 const focus=map.project([chosen[7],chosen[8]],z);focus.y-=y<400?34:40;
 map.setView(map.unproject(focus,z),z,{animate:false});drawMarkers()
}
function showCommerce(){
 closePop();layerMode='';shops.active=true;shops.category=-1;shops.anchor=chosen.id;requestStores();
 centerShop()
}
function shopArea(){
 const y=chosen[7],x=chosen[8],rad=shops.radius,ans=[];
 for(let a=Math.floor((y-.011)*50);a<=Math.floor((y+.011)*50);a++){
   for(let b=Math.floor((x-.014)*50);b<=Math.floor((x+.014)*50);b++){
     for(const [dy,dx,k,n] of shops.data[a+'/'+b]||[]){
       const pos=[a/50+dy/1e5,b/50+dx/1e5],m=map.distance([y,x],pos);
       if(m<=rad)ans.push({pos,k,n,m:Math.round(m)})
     }
   }
 }
 return ans.sort((a,b)=>a.m-b.m)
}
function shopPopup(r){
 const addr='https://map.naver.com/p/search/'+encodeURIComponent(region(chosen)+' '+r.n);
 return '<strong>'+esc(r.n)+'</strong><br>'+storefront[r.k][0]+' · 기준점에서 '+measure(r.m)+'<br><a href="'+addr+'" target="_blank" rel="noopener">지도에서 확인 ↗</a>'
}
function drawShops(){
 if(!map||!chosen)return;
 if(shops.layer)shops.layer.clearLayers();
 const panel=$('#commerce');panel.classList.toggle('expanded',shops.active);$('#canvas').classList.toggle('shopFocus',shops.active);
 if(!shops.active){panel.innerHTML='<button class="shopTrigger" data-do="shopMap" title="단지 주변 상권">'+storeIcon(1)+' 상권</button>';return}
 if(!shops.layer)shops.layer=L.layerGroup().addTo(map);
 const close='<button class="shopClose" data-do="endShop" aria-label="상권 닫기">'+icon('x',17)+'</button>';
 if(!shops.data){panel.innerHTML='<div class="shopStrip">'+(shops.error?'<button data-do="shopMap">상권 자료 다시 받기</button>':'주변 가게를 찾는 중…')+close+'</div>';return}
 const rows=shopArea(),cat=shops.category,rad=shops.radius,origin=[chosen[7],chosen[8]];
 const visible=shops.visible=rows.filter(r=>cat===-1||r.k===cat);
 const buckets=storefront.map(()=>0);for(const r of rows)buckets[r.k]++;
 const cats=[['전체',rows.length],...storefront.map(([n],i)=>[n,buckets[i]])];
 panel.innerHTML='<div class="shopStrip"><div class="shopPills">'+cats.map(([label,count],j)=>'<button data-scat="'+(j-1)+'" class="'+(cat===j-1?'active':'')+'" '+(!count?'disabled':'')+'>'+(j?storeIcon(j-1):'')+label+' <b>'+count+'</b></button>').join('')+'</div>'+close+'</div><div class="shopMeta"><button data-do="backShop" class="origin">'+icon('focus',14)+esc(chosen[9]===1?chosen[3]:chosen[9]===2?chosen[4]+' 중심':meta.places[chosen[0]][1]+' 중심')+'</button>'+[500,1000].map(m=>'<button data-srad="'+m+'" class="'+(rad===m?'cur':'')+'">'+(m===500?'500m':'1km')+'</button>').join('')+'<button data-do="shopList">목록 '+visible.length+icon('next',13)+'</button></div>';
 const sel=panel.querySelector('.shopPills .active');if(sel)sel.parentElement.scrollLeft=Math.max(0,sel.offsetLeft-sel.parentElement.clientWidth/2);
 L.circle(origin,{radius:rad,color:'#088a80',weight:2,opacity:.7,dashArray:'7 6',fillColor:'#26bca7',fillOpacity:.065,interactive:false}).addTo(shops.layer);
 L.marker(origin,{icon:L.divIcon({className:'bizCenter',iconSize:[28,28],iconAnchor:[14,14],html:miniHouse}),zIndexOffset:2500}).bindTooltip(esc(chosen[9]===1?chosen[3]:'행정구역 중심')).addTo(shops.layer);
 const size=map.getSize(),mid=map.latLngToContainerPoint(origin),used=[{x:mid.x,y:mid.y,w:18}];
 let n=0;
 for(const r of visible){
   const pt=map.latLngToContainerPoint(r.pos);
   if(pt.y<0||pt.y>size.y||pt.x<0||pt.x>size.x)continue;
   const [label,color]=storefront[r.k],abbr=r.n.length>10?r.n.slice(0,9)+'…':r.n;
   const w=(map.getZoom()>=16?Math.min(70,19+6*abbr.length):14);
   const occupied=used.some(v=>Math.abs(v.x-pt.x)<w+v.w+3&&Math.abs(v.y-pt.y)<31);
   if(occupied||n>90){
     L.circleMarker(r.pos,{radius:3.8,weight:1,color:'white',fillColor:color,fillOpacity:.85}).bindPopup(shopPopup(r)).addTo(shops.layer);continue
   }
   n++;used.push({x:pt.x,y:pt.y,w});
   const ic=L.divIcon({className:'bizPoint',iconAnchor:[w,13],iconSize:[w*2,26],html:'<span style="--hue:'+color+'">'+storeIcon(r.k)+(w>14?'<b>'+esc(abbr)+'</b>':'')+'</span>'});
   L.marker(r.pos,{icon:ic,title:r.n,riseOnHover:true}).bindPopup(shopPopup(r)).addTo(shops.layer)
 }
}
function shopList(){
 const s=shops.visible;
 pop('주변 상권 · '+s.length+'곳','<p class="hint">'+esc(chosen[9]===1?chosen[3]+' 추정 위치':'행정구역 중심 · 단지 위치 미확인')+' 반경 '+measure(shops.radius)+' · 직선거리 순입니다. 소상공인시장진흥공단 상가 자료 중 7개 분류만 집계합니다. 배경 지도의 음식점 등은 집계에서 제외합니다. 영업 여부와 실제 위치는 확인이 필요합니다.</p>'+s.map(({k,n,m},i)=>'<button class="factLink" data-shop-index="'+i+'"><span>'+esc(n)+'<small>'+storefront[k][0]+'</small></span><b>'+measure(m)+'</b></button>').join('')+(!s.length?'<p class="blank">이 범위에 수록된 업체가 없습니다.</p>':''))
}
Object.assign(commands,{shopMap:showCommerce,backShop:centerShop,shopList,endShop:()=>{shops.active=false;map.closePopup();center()}});
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el)return;
 const v=el.dataset;
 if(v.scat!=null){shops.category=+v.scat;map.closePopup();drawShops()}
 if(v.srad){shops.radius=+v.srad;map.closePopup();centerShop()}
 if(v.shopIndex!=null){
   const r=shops.visible[+v.shopIndex];closePop();map.setView(r.pos,17,{animate:false});
   L.popup({autoPan:false,offset:[0,-14]}).setLatLng(r.pos).setContent(shopPopup(r)).openOn(map)
 }
});
