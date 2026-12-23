'use strict';
// Vector tiles use OpenMapTiles coordinates. Render only tiles in the viewport.
function addStreetLayer(map) {
  const catalog=fetch('https://tiles.openfreemap.org/planet').then(r=>r.json()).then(j=>{
    const url=j.tiles[0];
    if(!url.startsWith('https://tiles.openfreemap.org/'))throw Error();
    return url;
  }).catch(()=>null);
  const cache=new Map();
  async function vector(url){
    if(cache.has(url))return cache.get(url);
    const request=fetch(url).then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer()})
      .then(buf=>new VectorTile(new Pbf(new Uint8Array(buf))).layers)
      .catch(e=>{cache.delete(url);throw e});
    if(cache.size>42)cache.delete(cache.keys().next().value);
    cache.set(url,request);return request;
  }
  map.localRoads=async (x,y)=>{
    const tmpl=await catalog;
    if(!tmpl)throw Error('No tile service');
    const layers=await vector(tmpl.replace('{x}',x).replace('{y}',y).replace('{z}',14));
    return layers.transportation
  };
  const Street=L.GridLayer.extend({
    createTile(coord,done){
      const tile=L.DomUtil.create('canvas','leaflet-tile');
      const dpr=Math.min(2,window.devicePixelRatio||1);
      tile.width=tile.height=512*dpr;
      tile.style.backgroundColor='#f7f5ef';
      const z=Math.min(coord.z-1,14),sub=2**(coord.z-1-z);
      const x=Math.floor(coord.x/sub),y=Math.floor(coord.y/sub);
      catalog.then(async tmpl=>{
        if(!tmpl)throw Error('Unavailable');
        const url=tmpl.replace('{x}',x).replace('{y}',y).replace('{z}',z);
        const layers=await vector(url);
        if(!tile.isConnected)return;
        // Allocate the canvas only for a visible tile with data.
        const ctx=tile.getContext('2d');
        ctx.scale(dpr,dpr);
        paint(ctx,layers,coord.z,sub,coord.x%sub,coord.y%sub);
        document.querySelector('#maperror').hidden=true;
        done(null,tile);
      }).catch(err=>{
        if(!tile.isConnected)return;
        const msg=document.querySelector('#maperror');msg.hidden=false;
        msg.textContent='배경 지도를 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.';
        done(err,tile);
      });
      return tile;
    }
  });
  return new Street({tileSize:512,keepBuffer:1,updateWhenIdle:true,
    attribution:'<a target="_blank" rel="noopener" href="https://openfreemap.org/">OpenFreeMap</a> · <a target="_blank" rel="noopener" href="https://openmaptiles.org/">© OpenMapTiles</a> · <a target="_blank" rel="noopener" href="https://openstreetmap.org/copyright">© OpenStreetMap contributors</a>'}).addTo(map);
}
function paint(c,layers,z,s,ox,oy) {
  c.lineJoin='round';c.lineCap='round';
  const taken=[],texts=[];
  function each(key,fn){
    const layer=layers[key]; if(!layer)return;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),p=f.properties;
      fn(f,p,p.class)
    }
  }
  function pos(f,pt){return [512*(pt.x*s/f.extent-ox),512*(pt.y*s/f.extent-oy)]}
  function draw(f,fill,stroke,w=1){
    c.beginPath();
    for(const ring of f.loadGeometry()){
      for(let i=0;i<ring.length;i++) {
        const [x,y]=pos(f,ring[i]); if(!i)c.moveTo(x,y);else c.lineTo(x,y);
      }
    }
    if(fill){c.fillStyle=fill;c.fill('evenodd')}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
  }
  const land={commercial:'#fcebdc',retail:'#ffead6',residential:'#f2f1ef',industrial:'#e9e8eb',pitch:'#c6e5ce',school:'#f4ebd8',hospital:'#fbeaeb',stadium:'#d8edda',park:'#c9e7cf',cemetery:'#d3e6d0',playground:'#d3ecd9',library:'#ece8df'};
  each('landuse',(f,p,k)=>{if(land[k])draw(f,land[k])});
  each('park',f=>draw(f,'#c9eab9'));
  each('landcover',(f,p,k)=>draw(f,k==='wood'?'#bce4c1':k==='sand'?'#f5e8c9':'#d2ebd5'));
  each('waterway',(f,p,k)=>{if(k==='river'||k==='canal'||z>13)draw(f,null,'#a6d8f8',z>=14?3:1.6)});
  each('water',f=>draw(f,'#a6d8f8'));
  if(z>=15)each('building',(f,p)=>draw(f,p.render_height>20?'#d9dfe6':'#e8e5e0',z>15?'#cfd6e0':null,.6));
  const width={motorway:6,trunk:5.8,primary:5,secondary:4.2,tertiary:3.4,minor:2.2,service:1.3,path:.85};
  const scale=Math.max(.35,Math.min(3.6,2**((z-14)/2.3)));
  for(const pass of [0,1]){
    each('transportation',(f,p,k)=>{
      if(!width[k]||f.type!==2||(z<15&&['path','service'].includes(k)))return;
      const w=scale*width[k];
      if(!pass){if(w>=2.2)draw(f,null,'#dce1e6',w+1.6);return}
      draw(f,null,['motorway','trunk'].includes(k)?'#ffdc94':k==='primary'?'#fff1c9':'#ffffff',w);
    })
  }
  each('transportation',(f,p,k)=>{
    if(k==='rail'||k==='transit'){
      c.setLineDash([5,3]);draw(f,null,k==='rail'?'#b0b5bf':'#95cabe',z>13?1.7:.9);c.setLineDash([])
    }
  });
  const label=(f,p,rank,size,color,symbol='',suffix='')=>{
    let name=p['name:ko']||p.name;
    if(!name||name.length>16)return;
    const r=f.loadGeometry()[0];if(!r||!r.length)return;
    let [x,y]=pos(f,r[Math.floor(r.length/2)]);
    if(x<0||y<0||x>512||y>512)return;
    if(suffix&&!name.endsWith(suffix))name+=suffix;
    texts.push({rank,name,x,y,size,color,symbol})
  };
  each('place',(f,p,k)=>{
    if(['city','town','suburb','borough','quarter','village','neighbourhood'].includes(k)){
      if(z>=15&&['city','town','borough','suburb'].includes(k))return;
      label(f,p,2,k==='city'?17:k==='borough'?16:14,'#707f93');
    }
  });
  each('poi',(f,p,k)=>{
    if(k==='railway'&&p.subclass!=='subway_entrance')label(f,p,1,12,'#287b89','M','역');
    if(z>=15&&k==='park')label(f,p,4,11,'#408968');
    if(z>=15&&k==='school'&&/학교$/.test(p.name||''))label(f,p,5,11,'#92784a');
    if(z>=15&&['town_hall','library','stadium'].includes(k))label(f,p,5,11,'#49709c');
    if(z>=14&&typeof commerceStyle==='function'){
      const t=commerceStyle(k,p.subclass,z);if(t)label(f,p,t[0],z>15?11.5:10.5,t[1],t[2])
    }
  });
  each('water_name',(f,p)=>label(f,p,3,13,'#508ab9'));
  each('waterway',(f,p,k)=>{if(k==='river')label(f,p,3,14,'#508ab9')});
  if(z>=14)each('transportation_name',(f,p,k)=>{if(['primary','secondary','trunk'].includes(k)&&f.type===2)label(f,p,7,10,'#94a0ae')});
  texts.sort((a,b)=>a.rank-b.rank);
  c.textAlign='center';c.textBaseline='middle';
  for(let {name,x,y,size,color,rank,symbol} of texts){
    c.font=(rank<=2?'700 ':'550 ')+size+'px "Noto Sans KR", "Malgun Gothic", sans-serif';
    const shop=symbol&&symbol!=='M';
    if(shop&&name.length>11)name=name.slice(0,10)+'…';
    const w=c.measureText(name).width/2+(symbol?13:5);
    if(x<w||x>512-w||y<10||y>502||taken.some(v=>Math.abs(v.x-x)<w+v.w+9&&Math.abs(v.y-y)<size+(z>15?7:12)||name===v.name&&!shop))continue;
    taken.push({x,y,w,name});
    c.strokeStyle='rgba(255,255,255,.9)';c.lineWidth=3;
    const cx=x+(symbol?9:0);
    c.strokeText(name,cx,y);c.fillStyle=color;c.fillText(name,cx,y);
    if(symbol){
      c.beginPath();c.arc(x-w+9,y,8,0,Math.PI*2);c.lineWidth=2.6;c.stroke();c.fill();
      if(shop){c.save();c.translate(x-w+3,y-6);c.scale(.5,.5);c.strokeStyle='#fff';c.lineWidth=2.5;c.stroke(new Path2D(shopsGlyph[symbol]));c.restore();continue}
      c.fillStyle='#fff';c.font='bold 9px Arial';c.fillText(symbol,x-w+9,y);
    }
  }
}
