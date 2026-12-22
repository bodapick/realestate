import stops from './stops.mjs';
const ORIGIN='https://bodapick.github.io';
const BASE='https://apis.data.go.kr/1613000/ArvlInfoInqireService/getSttnAcctoArvlPrearngeInfoList';
const TTL=30000, PER_DAY=8000;
const json=(data,status=200)=>Response.json(data,{status,headers:{
  'access-control-allow-origin':ORIGIN,'vary':'Origin','cache-control':'no-store',
  'x-content-type-options':'nosniff','referrer-policy':'no-referrer'
}});
const failure=(reason,status=503)=>json({error:reason},status);
function station(path){
 const m=/^\/v1\/(0|[1-9]\d{0,5})\/([A-Za-z0-9_-]{3,30})$/.exec(path);
 if(!m)return;
 const i=Number(m[1]),key=stops[i>>8]?.split(' ')[i&255];
 if(key?.split(':')[1]===m[2])return key
}
export function normalize(feed,node){
 const response=feed?.response,body=response?.body;
 if(!['00','0'].includes(String(response?.header?.resultCode))||!body)throw Error('source');
 const items=body.items?.item;
 if(!items&&Number(body.totalCount)!==0)throw Error('format');
 const rows=[];
 for(const item of [].concat(items||[])){
   if(String(item.nodeid)!==node)continue;
   const seconds=Number(item.arrtime),remaining=Number(item.arrprevstationcnt);
   const route=String(item.routeno??'').trim().slice(0,40);
   if(!route||!Number.isInteger(seconds)||seconds<0||seconds>43200||item.arrtime==null||item.arrtime==='')continue;
   rows.push({route,seconds,remaining:Number.isInteger(remaining)&&remaining>=0&&item.arrprevstationcnt!=null&&item.arrprevstationcnt!==''?remaining:null})
 }
 if(!rows.length&&Number(body.totalCount)>0)throw Error('mismatch');
 return rows.sort((a,b)=>a.seconds-b.seconds).slice(0,30)
}
export class ArrivalBudget{
 constructor(state,env){
    this.state=state;this.env=env;this.pending=new Map();this.cache=new Map();this.pause=0
 }
 async load(key){
   const day=new Date(Date.now()+32400000).toISOString().slice(0,10);
   const ok=await this.state.storage.transaction(async tx=>{
     const last=await tx.get('meter'),n=last?.day===day?last.n:0;
     if(n>=PER_DAY)return false;
     await tx.put('meter',{day,n:n+1});return true
   });
   if(!ok)return {error:'limit'};
   const [cityCode,nodeId]=key.split(':');
   let reason='upstream',timer;
   try{
      const params=new URLSearchParams({serviceKey:decodeURIComponent(this.env.TAGOKEY.trim()),cityCode,nodeId,pageNo:'1',numOfRows:'100',_type:'json'});
      const controller=new AbortController();
      timer=setTimeout(()=>controller.abort(),7500);
      const res=await fetch(BASE+'?'+params,{redirect:'manual',signal:controller.signal});
      if(res.status===429)reason='limit';
      if(!res.ok)throw Error('source');
      const raw=await res.text();
      if(raw.length>150000)throw Error('size');
      if(/LIMITED_NUMBER|QUOTA_EXCEEDED/i.test(raw))reason='limit';
      const feed=JSON.parse(raw);
      if(String(feed?.response?.header?.resultCode)==='22')reason='limit';
      const rows=normalize(feed,nodeId);
      const data={at:Date.now(),node:nodeId,rows};
      if(this.cache.size>=240)this.cache.delete(this.cache.keys().next().value);
      this.cache.set(key,data);return data
   }catch{
      this.pause=Date.now()+(reason==='limit'?60000:12000);
      return {error:reason}
   }finally{clearTimeout(timer)}
 }
 async fetch(req){
   const key=station(new URL(req.url).pathname);
   if(!key)return failure('unknown',404);
   if(!this.env.TAGOKEY)return failure('pending');
   const hit=this.cache.get(key);
   if(hit&&Date.now()-hit.at<TTL)return json(hit);
   if(this.pause>Date.now())return failure('upstream');
   if(!this.pending.has(key)){
      if(this.pending.size>=4)return failure('busy',429);
      this.pending.set(key,this.load(key).finally(()=>this.pending.delete(key)))
   }
   const data=await this.pending.get(key);
   return data.error?failure(data.error,data.error==='limit'?429:503):json(data)
 }
}
export default {
 async fetch(req,env){
   try{
     const url=new URL(req.url);
     if(req.method!=='GET'||url.search)return failure('invalid',400);
     if(url.pathname==='/health')return json({ready:Boolean(env.TAGOKEY)});
     if(req.headers.get('Origin')!==ORIGIN)return failure('origin',403);
     if(!station(url.pathname))return failure('unknown',404);
     if(!env.TAGOKEY)return failure('pending');
     const client=req.headers.get('CF-Connecting-IP')||'unknown';
     if(!(await env.BURST.limit({key:client})).success)return failure('busy',429);
     const key=env.BUDGET.idFromName('national');
     return await env.BUDGET.get(key).fetch('https://internal'+url.pathname)
   }catch{return failure('temporary')}
 }
};
