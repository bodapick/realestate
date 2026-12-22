import {test} from 'node:test';
import assert from 'node:assert/strict';
import edge,{normalize,ArrivalBudget} from '../worker/index.mjs';
import stops from '../worker/stops.mjs';
const api='https://local.test/v1/',origin='https://bodapick.github.io';
const record=n=>stops[n>>8].split(' ')[n&255].split(':')[1];
const path=i=>api+i+'/'+record(i);
const req=(i=0)=>new Request(path(i),{headers:{origin}});
function feed(nodeid,overrides={}){
 const item={nodeid,arrtime:120,routeno:'220',arrprevstationcnt:2,...overrides};
 return {response:{header:{resultCode:'00'},body:{totalCount:1,items:{item}}}}
}
function budget(n=0){
 let meter={n,day:new Date(Date.now()+32400000).toISOString().slice(0,10)};
 const storage={transaction:fn=>fn({get:()=>meter,put:(_,val)=>{meter=val}})};
 return new ArrivalBudget({storage},{TAGOKEY:'fake'})
}
test('only approved origin, GET, configured stops and rate-limited callers',async()=>{
 const env={TAGOKEY:'fake',BURST:{limit:async()=>({success:false})}};
 for(const [input,code] of [[new Request(path(0)),403],[new Request(path(0),{method:'POST'}),400],[new Request(path(0)+'?x=1'),400],[new Request(path(0)+'Z',{headers:{origin}}),404],[req(),429]]){
   assert.equal((await edge.fetch(input,env)).status,code)
 }
 assert.equal((await edge.fetch(req(),{})).status,503)
});
test('only the requested stop, no fabricated zeros',()=>{
 assert.deepEqual(normalize(feed('a'),'a'),[{route:'220',seconds:120,remaining:2}]);
 assert.throws(()=>normalize(feed('b'),'a'));
 assert.throws(()=>normalize(feed('a',{arrtime:null}),'a'));
 assert.deepEqual(normalize({response:{header:{resultCode:'00'},body:{totalCount:0}}},'a'),[])
});
test('merge 20 concurrent reads and share cache, block excessive fanout and daily overflow',async t=>{
 let count=0;
 t.mock.method(globalThis,'fetch',async url=>{
   count++;
   const node=new URL(url).searchParams.get('nodeId');
   await new Promise(r=>setTimeout(r,12));
   return Response.json(feed(node))
 });
 const b=budget();
 const res=await Promise.all(Array.from({length:20},()=>b.fetch(req())));
 assert.ok(res.every(v=>v.ok));
 assert.equal((await b.fetch(req())).status,200);assert.equal(count,1);
 const multiple=await Promise.all([1,2,3,4,5].map(i=>b.fetch(req(i))));
 assert.deepEqual(multiple.map(r=>r.status),[200,200,200,200,429]);
 assert.equal((await budget(8000).fetch(req())).status,429);assert.equal(count,5)
});
test('upstream failure pauses new calls and never returns credentials',async t=>{
 let n=0;
 t.mock.method(globalThis,'fetch',async()=>{n++;throw Error('fake')});
 const b=budget();
 for(const i of [1,2]){
   const r=await b.fetch(req(i));assert.equal(r.status,503);
   assert.deepEqual(await r.json(),{error:'upstream'})
 }
 assert.equal(n,1)
});
