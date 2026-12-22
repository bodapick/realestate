'use strict';
let layerMode='',extraLayers,alerts=[],alertRun=0;
const numField=(id,name,v,min,max)=>'<label class="toolNum"><span>'+name+'</span><input required id="'+id+'" type="number" min="'+min+'" max="'+max+'" step="any" value="'+v+'"></label>';
function annuity(p,rate,years){const i=rate/1200,n=Math.round(years*12);return i?p*i/(1-(1+i)**-n):p/n}
function readLocal(k,fallback){try{return JSON.parse(localStorage.getItem('boda-'+k))||fallback}catch{return fallback}}
function saveLocal(k,v){try{localStorage.setItem('boda-'+k,JSON.stringify(v));return true}catch{return false}}
let seen=readLocal('seen',{}),offers=readLocal('offers',[]);
function markSeen(a){
 const k=a[2];seen[k]=[a[10]?.[0]||0,a[11]?.[0]||0,a[10]?.[2],a[11]?.[2]];
 saveLocal('seen',seen);alerts=alerts.filter(x=>x.a!==a);updateBadge()
}
function updateBadge(){
 const btn=$('#saved');btn.classList.toggle('news',!!alerts.length);
 $('#count').textContent=alerts.length?'새 '+alerts.length:favorites.length||''
}
async function checkAlerts(){
 const run=++alertRun;alerts=[];
 for(const key of favorites){
   const a=byKey.get(key);if(!a)continue;
   if(!seen[key]){markSeen(a);continue}
   const before=seen[key];
   for(const t of [0,1]){
     const r=a[10+t];if(!r||r[0]<before[t]||r[0]===before[t]&&r[2]===before[2+t])continue;
     const entry={a,t,date:r[0],price:r[2],area:r[1],high:false,changed:r[0]===before[t]};
     alerts.push(entry);updateBadge();
     if(!t&&!entry.changed)try{
       const block=await requestArea(a[0]);if(run!==alertRun)return;
       const old=[...newRows(a,0),...block[a[1]][0]].filter(q=>area(q[1])===area(r[1])&&q[0]<r[0]);
       entry.high=!!old.length&&old.every(q=>q[2]<r[2])
     }catch{}
   }
 }
 updateBadge()
}
function showAlerts(){
 pop('관심 단지 · 새 거래','<p class="hint">같은 브라우저에서 자료가 갱신된 사이트를 열면 저장 시점과 최신 계약일·가격을 비교합니다. 같은 날의 대표 가격 변경을 포함하며 과거 계약의 뒤늦은 신고는 누락될 수 있습니다. 신고가는 수록 기간의 같은 면적대 기준입니다.</p>'+
 alerts.map(x=>'<button class="item" data-news="'+x.a.id+'" data-t="'+x.t+'"><span class="itemtext"><b>'+esc(x.a[3])+(x.high?' · 신고가':'')+'</b><small>'+ymd(x.date)+' · '+x.area+'㎡ · '+(x.t?'전세':'매매')+(x.changed?' 정정·변경':'')+'</small></span><b>'+money(x.price)+'</b></button>').join('')+
 (alerts.length?jumpBtn('새 거래 모두 확인','clearNews'):'<p class="hint">새로 확인할 거래가 없습니다.</p>')+'<h3>관심 단지 '+favorites.length+'곳</h3>'+favorites.map(k=>aptButton(byKey.get(k))).join('')+(!favorites.length?'<p class="blank">단지의 ☆를 눌러 알림을 시작하세요.</p>':''))
}
function toolkit(){
 pop('부동산 도구',[['finance','내 집 마련 계산기','매매가 · 원리금 · 세금 · 필요 현금','chart'],['offers','급매 후보 비교','직접 확인한 호가와 같은 면적의 매매 비교','tower'],['lowSales','낮은 실거래 찾기','최근 계약 중 직전 중앙 단가보다 5% 이상 낮은 사례','search'],['saved','새 거래 알림','관심 단지 최신 계약 및 신고가 '+alerts.length+'건','star'],['layers','개발·생활 지도','철도와 택지, 정비 공고, 사업장, 생활시설','map'],['info','자료와 갱신일','당월 수록 범위와 공식 자료','info']].map(([k,n,d,i])=>'<button class="item" data-do="'+k+'">'+icon(i,23)+'<span class="itemtext"><b>'+n+'</b><small>'+d+'</small></span>'+icon('next',16)+'</button>').join(''))
}
function finance(){
 const price=(state.size!=null?getRow(chosen.id,state.size):bestRow(chosen.id))?.[7]?.[1]||chosen[10]?.[2]||0;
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
function showOffers(){
 if(!byBand)return pop('급매 후보 비교',missingStats());
 const a=chosen,candidates=[...byBand[a.id][0].values()].filter(r=>r[2]>=0&&r[7]?.[0]>=3).sort((a,b)=>b[7][0]-a[7][0]);
 const r=candidates.find(x=>x[2]===state.size)||candidates[0];
 const passing=offers.map((o,i)=>({o,i,row:getRow(byKey.get(o.key)?.id,o.b)})).filter(x=>x.row?.[7]?.[0]>=3).map(x=>({...x,diff:100*(x.o.price/x.row[7][1]-1)})).sort((a,b)=>a.diff-b.diff);
 pop('급매 후보 · 호가 비교','<div class="toolForm"><h3>'+esc(a[3])+'</h3><p class="hint">지도에서 단지 선택 후 확인한 호가를 등록하세요. 이 기기에만 저장됩니다. 매물 제공처와 실시간으로 연결되지 않습니다.</p>'+
 (r?choose('offerBand','대상 전용면적',candidates.map(r=>[r[2],bandName(r[2])+' · '+r[7][0]+'건']),r[2])+numField('offerPrice','확인한 호가 (만원)','',1,1e8)+'<div id="askDelta"></div><button class="primary" data-do="saveOffer">내 매물 목록에 추가</button>':'<p class="hint">6개월 매매가 3건 이상인 면적이 없습니다.</p>')+
 '<h3>낮은 가격 차이 순 · '+passing.length+'건</h3>'+passing.map(({o,i,row,diff})=>'<div class="offerItem"><button class="factLink" data-peer="'+row[0]+'" data-b="'+o.b+'"><span>'+esc(all[row[0]][3])+'<small>'+bandName(o.b)+' · '+money(o.price)+' · '+esc(o.date)+'</small></span>'+rate(diff)+'</button><button data-remove="'+i+'" aria-label="매물 삭제">삭제</button></div>').join('')+
 '<p class="hint">'+asOf()+'까지 6개월 매매 중앙값 대비입니다. 같은 면적도 동·층·향에 따라 가격이 다릅니다. 표본 부족 매물은 숨깁니다.</p>'+jumpBtn('이미 체결된 저가 거래 보기','lowSales')+'</div>');offerDiff()
}
function offerDiff(){
 const el=$('#askDelta');if(!el)return;
 const v=getRow(chosen.id,+$('#offerBand').value)[7],price=+$('#offerPrice').value;
 el.innerHTML=labRow('6개월 중앙값',money(v[1]))+(price>0?labRow('호가 차이',rate((price/v[1]-1)*100)):'')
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
 saveOffer:()=>{if(!$('#offerPrice').reportValidity())return;offers.push({key:chosen[2],b:+$('#offerBand').value,price:+$('#offerPrice').value,date:new Date().toLocaleDateString('ko-KR')});if(!saveLocal('offers',offers))toast('이 탭에서만 저장됩니다.');showOffers()}
});
document.addEventListener('input',e=>{if(e.target.closest('.toolForm')){calculate();offerDiff()}});
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el)return;const v=el.dataset;
 if(v.news!=null){const a=all[+v.news];state.type=+v.t;markSeen(a);selectApt(a)}
 if(v.remove!=null){offers.splice(+v.remove,1);saveLocal('offers',offers);showOffers()}
 if(v.layer!=null)selectLayer(v.layer);
 if(v.project!=null){const q=contextDB.points[+v.project];selectLayer(q[0]);map.setView([q[2],q[3]],14,{animate:false});drawMarkers()}
 if(v.track!=null){const q=contextDB.projects[+v.track];selectLayer('철도');map.fitBounds(L.polyline(q[3]).getBounds(),{maxZoom:14,padding:[40,65],animate:false});drawMarkers()}
});
