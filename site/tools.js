'use strict';
let layerMode='',extraLayers,alerts=[],alertRun=0;
const numField=(id,name,v,min,max)=>'<label class="toolNum"><span>'+name+'</span><input required id="'+id+'" type="number" min="'+min+'" max="'+max+'" step="any" value="'+v+'"></label>';
function annuity(p,rate,years){const i=rate/1200,n=Math.round(years*12);return i?p*i/(1-(1+i)**-n):p/n}
function readLocal(k,fallback){try{return JSON.parse(localStorage.getItem('boda-'+k))||fallback}catch{return fallback}}
function saveLocal(k,v){try{localStorage.setItem('boda-'+k,JSON.stringify(v));return true}catch{return false}}
let seen=readLocal('seen',{}),offers=readLocal('offers',[]);
if(!Array.isArray(offers))offers=[];
else offers=offers.filter(o=>o&&Number.isFinite(o.price)&&Number.isFinite(o.b));
function markSeen(a){
 const k=a[2];seen[k]=[a[10]?.[0]||0,a[11]?.[0]||0,a[10]?.[2],a[11]?.[2],a[10]?.[1],a[11]?.[1]];
 saveLocal('seen',seen);alerts=alerts.filter(x=>x.a!==a);updateBadge()
}
function updateBadge(){
 const btn=$('#saved');btn.classList.toggle('news',!!alerts.length);
 $('#count').textContent=alerts.length?'새 '+alerts.length:favorites.length||''
}
async function checkAlerts(){
 ++alertRun;alerts=[];
 for(const key of favorites){
   const a=byKey.get(key);if(!a)continue;
   if(!seen[key]){markSeen(a);continue}
   const before=seen[key];
   for(const t of [0,1]){
     const r=a[10+t];if(!r||r[0]===before[t]&&r[2]===before[2+t]&&(before[t+4]==null||before[t+4]===r[1]))continue;
     const entry={a,t,date:r[0],price:r[2],area:r[1],high:false,changed:r[0]<=before[t],diff:before[t+4]===r[1]&&before[t+2]?100*(r[2]/before[t+2]-1):null};
     alerts.push(entry);updateBadge();

   }
 }
 updateBadge()
}
async function watchHighs(){
 const id=++alertRun;
 for(const entry of alerts.filter(x=>!x.t&&!x.changed&&!x.checked)){
   if(id!==alertRun||!$('#popup').open||!$('#popbody [data-news]'))return;
   try{
     const {a}=entry,block=await requestArea(a[0]);
     if(id!==alertRun)return;
     const past=[...newRows(a,0),...block[a[1]][0]].filter(q=>area(q[1])===area(entry.area)&&q[0]<entry.date);
     entry.high=!!past.length&&past.every(q=>q[2]<entry.price);
     entry.checked=true;
     const label=$('#popbody [data-watch-high="'+a.id+'"]');
     if(label&&entry.high)label.textContent=' · 신고가'
   }catch{}
 }
}
function watchCard(a){
 return '<div class="watchCard"><div class="row"><b>'+esc(a[3])+'</b><button data-watch-remove="'+a.id+'" aria-label="관심 해제">관심 해제</button></div><small>'+esc(region(a)+' '+a[4])+'</small><div class="watchPair">'+
 [0,1].map(t=>{
   const r=a[t+10];return r?'<button data-news="'+a.id+'" data-t="'+t+'"><span>'+(t?'전세':'매매')+' · '+(unitInfo(a,r[1]).label||area(r[1])+'㎡대')+'</span><b>'+money(r[2])+'</b><small>'+ymd(r[0]).slice(2)+' · '+r[1]+'㎡</small></button>':''
 }).join('')+'</div></div>'
}
function showAlerts(){
 pop('관심 단지 · 새 거래','<p class="hint">같은 브라우저에서 자료가 갱신된 사이트를 열면 저장 시점과 최신 계약일·가격을 비교합니다. 등락률은 저장 당시와 전용면적이 같은 경우만 표시합니다. 같은 날의 대표 가격 변경을 포함하며 과거 계약의 뒤늦은 신고는 누락될 수 있습니다. 신고가는 수록 기간의 같은 면적대 기준입니다.</p>'+
 alerts.map(x=>'<button class="item" data-news="'+x.a.id+'" data-t="'+x.t+'"><span class="itemtext"><b>'+esc(x.a[3])+'<span data-watch-high="'+(x.t?-1:x.a.id)+'">'+(x.high?' · 신고가':'')+'</span></b><small>'+ymd(x.date)+' · '+x.area+'㎡ · '+(x.t?'전세':'매매')+(x.changed?' 정정·변경':'')+'</small></span><b>'+money(x.price)+(x.diff==null?'':'<br>'+rate(x.diff))+'</b></button>').join('')+
 (alerts.length?jumpBtn('새 거래 모두 확인','clearNews'):'<p class="hint">새로 확인할 거래가 없습니다.</p>')+'<h3>관심 단지 '+favorites.length+'곳</h3>'+favorites.map(k=>watchCard(byKey.get(k))).join('')+(!favorites.length?'<p class="blank">단지의 ☆를 눌러 알림을 시작하세요.</p>':''));
 if(alerts.length)watchHighs()
}
function toolkit(){
 pop('부동산 도구',[['finance','내 집 마련 계산기','매매가 · 원리금 · 세금 · 필요 현금','chart'],['offers','저장 매물','매매·전세 호가와 실거래 비교 · 원문 링크','tower'],['lowSales','낮은 실거래 찾기','최근 계약 중 직전 중앙 단가보다 5% 이상 낮은 사례','search'],['saved','새 거래 알림','관심 단지 최신 계약 및 신고가 '+alerts.length+'건','star'],['layers','개발·생활 지도','철도와 택지, 정비 공고, 사업장, 생활시설','map'],['info','자료와 갱신일','당월 수록 범위와 공식 자료','info']].map(([k,n,d,i])=>'<button class="item" data-do="'+k+'">'+icon(i,23)+'<span class="itemtext"><b>'+n+'</b><small>'+d+'</small></span>'+icon('next',16)+'</button>').join(''))
}
function finance(){
 const price=(state.size!=null?getRow(chosen.id,state.size):bestRow(chosen.id))?.[7]?.[1]||pickRow(chosen)?.[7]?.[1]||chosen.card?.rank.find(v=>!v[0]&&v[1]===state.size)?.[3]?.[1]||chosen[10]?.[2]||0;
 pop('내 집 마련 계산기','<div class="toolForm"><p class="hint">'+esc(chosen[3])+' · 6개월 매매 중앙값 또는 최근가로 시작합니다. 금액 단위는 만원입니다. 실제 적용 세율과 비용을 입력하세요.</p>'+
 numField('cost','구입 가격',price,1,1e8)+numField('loan','대출 원금',Math.round(price*.5),0,1e8)+numField('apr','연 이자율 (%)',lab.interest,0,35)+numField('years','기간 (년)',30,1,50)+numField('tax','취득 관련 실효세율 (%)',0,0,50)+numField('fees','중개·등기 등 비용',0,0,1e7)+
 '<div id="outputCost"></div><p class="hint">원리금균등 · 금리 고정 가정. 세율과 기타 비용 기본값은 0입니다. 실제 대출 한도와 세액은 따로 확인하세요.</p><a class="extLink" href="https://www.wetax.go.kr/" target="_blank" rel="noopener">위택스에서 세금 확인 ↗</a></div>');calculate()
}
function calculate(){
 const el=$('#outputCost');if(!el)return;
 const [price,debt,r,n,t,f]=$$('#popbody input').map(i=>+i.value);
 if($$('#popbody input').some(i=>!i.validity.valid)||debt>price||!Number.isInteger(n)){el.textContent='대출은 구입가 이하, 기간은 1~50년 정수로 입력하세요.';return}
 const monthly=annuity(debt,r,n),tax=price*t/100;
 el.innerHTML=labRow('필요 현금',money(price-debt+tax+f)||'0원')+labRow('월 원리금',num(Math.round(monthly*10000))+'원')+labRow('금리 1%p 상승 시 월 납입',num(Math.round(annuity(debt,r+1,n)*10000))+'원')+labRow('전체 이자',money(Math.max(0,monthly*n*12-debt))||'0원')+labRow('추정 세금',money(tax)||'0원')
}
const layerOptions=['생활','철도','택지','정비','산단','청약','사업장'];
function showLayers(){
 if(!contextDB)return pop('주변 지도',waitLab());
 const keys=layerOptions.filter(k=>k!=='생활'||!browse.active&&contextDB.nearby[chosen.id]);
 pop('개발·생활 지도','<p class="hint">선택한 항목을 지도에 겹쳐 봅니다. 계획·공사·운영 구간이 섞여 있습니다. 노선과 사업 위치는 추정값입니다.</p><div class="layBtns">'+keys.map(k=>'<button class="'+(layerMode===k?'sel':'')+'" data-layer="'+k+'">'+k+'</button>').join('')+'<button data-layer="">표시 끄기</button></div><p class="hint">정비·산단은 주소에 해당 표현이 있는 청약 공고 사례입니다. 사업장은 국민연금 자료입니다. 아이콘을 선택해 내용을 확인하세요.</p><div class="rFlex"><button data-reach="tabplans">가까운 철도·택지·입주순으로 보기</button></div><h3>사업 위치 바로 보기</h3><div class="projectList">'+contextDB.points.map((q,i)=>['정비','산단'].includes(q[0])?'<button class="factLink" data-project="'+i+'"><span>'+esc(q[1])+'<small>'+esc(q[5])+'</small></span><b>'+q[0]+'</b></button>':'').join('')+'</div><h3>철도 사업</h3><div class="projectList">'+contextDB.projects.map(([_,n,s],i)=>'<button class="factLink" data-track="'+i+'"><span>'+esc(n)+'</span><b>'+esc(s)+'</b></button>').join('')+'</div>')
}
function selectLayer(k){
 revealMap();
 if(k==='청약')return switchScope('apply');pauseScope();
 closePop();shops.active=false;layerMode=k;if(state.tab!=='map')setTab('map');
 if(k==='생활'){center();const d=contextDB.nearby[chosen.id].filter(Boolean);if(d.length)map.fitBounds([[chosen[7],chosen[8]],...d.map(v=>[v[2],v[3]])],{padding:[64,86],maxZoom:17,animate:false})}
 drawMarkers()
}
function drawContext(){
 if(!map||!contextDB)return;
 if(!extraLayers)extraLayers=L.layerGroup().addTo(map);else extraLayers.clearLayers();
 const k=layerMode;$('#layerBtn').textContent=k||'테마';$('#layerBtn').classList.toggle('sel',!!k);
 if(!k)return;
 const bounds=map.getBounds().pad(.15);
 if(k==='철도')for(const [_,name,stage,lines,date,url] of contextDB.projects){
   const link=/^https:\/\/[a-z0-9.-]+\.go\.kr\//i.test(url)?'<br><a target="_blank" rel="noopener" href="'+esc(url)+'">발표자료 ↗</a>':'';
   L.polyline(lines,{color:name.includes('GTX')?'#8a3cc8':'#008e80',weight:5,opacity:.8,dashArray:'8,4'}).bindPopup('<b>'+esc(name)+'</b><br>'+esc(stage)+' · '+esc(date||'일정 확인 필요')+link).addTo(extraLayers)
 }
 const pts=k==='생활'?(contextDB.nearby[chosen.id]||[]).map((v,i)=>v?[k,v[1],v[2],v[3],accessLabels[i],measure(v[0])]:null).filter(Boolean):contextDB.points.filter(q=>q[0]===k);
 const used=[];
 for(const [type,n,y,x,stage,more] of pts){
   if(!bounds.contains([y,x]))continue;
   const pt=map.latLngToContainerPoint([y,x]);
   if(k!=='생활'&&used.some(t=>Math.abs(t.x-pt.x)<56&&Math.abs(t.y-pt.y)<28))continue;
   used.push(pt);
   const label=type==='생활'?stage:n;
   const ic=L.divIcon({className:'ctxPin',iconSize:[74,25],iconAnchor:[37,24],html:esc(label)});
   L.marker([y,x],{icon:ic,zIndexOffset:4000}).bindPopup('<b>'+esc(n)+'</b><br>'+esc(stage)+'<br>'+esc(more)).addTo(extraLayers)
 }
}
Object.assign(commands,{
 toolkit,finance,offers:showOffers,saved:showAlerts,layers:showLayers,lowSales:()=>openValue('fast'),
 clearNews:()=>{for(const key of favorites)markSeen(byKey.get(key));showAlerts()},
 noteOffer,refreshOffers:()=>withDialog(['stats'],refreshOffers)
});
document.addEventListener('input',e=>{if(e.target.closest('.toolForm')){calculate();offerDiff()}});
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el)return;const v=el.dataset;
 if(v.news!=null){const a=all[+v.news];state.type=+v.t;markSeen(a);selectApt(a,false,false,a[state.type+10]?area(a[state.type+10][1]):null)}
 if(v.watchRemove!=null){toggleStar(all[+v.watchRemove]);showAlerts()}
 if(v.remove!=null){offers.splice(+v.remove,1);syncOffers()}
 if(v.offerApt!=null){const o=offers[+v.offerApt];state.type=o.t===1?1:0;selectApt(byKey.get(o.key),false,false,o.b)}
 if(v.layer!=null)selectLayer(v.layer);
 if(v.project!=null){const q=contextDB.points[+v.project];selectLayer(q[0]);map.setView([q[2],q[3]],14,{animate:false});drawMarkers()}
 if(v.track!=null){const q=contextDB.projects[+v.track];selectLayer('철도');map.fitBounds(L.polyline(q[3]).getBounds(),{maxZoom:14,padding:[40,65],animate:false});drawMarkers()}
});
