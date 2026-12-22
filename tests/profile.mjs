import assert from 'node:assert/strict';
import {liveSlide} from '../live.js';
import {readGrid} from '../reader.js';
import {unpack} from '../photos.js';
const username='example.profile',base='https://www.instagram.com',profile=new URL(base+'/'+username+'/');
let flatten=false,rate=false,mockFail=true;
const src=(c,i)=>'https://s.cdninstagram.com/v/t/'+c+'_'+i+'.jpg?sig=abc';
const image=(code,i)=>({media_type:1,image_versions2:{candidates:[{url:src(code,i),width:1080,height:1350}]}});
const bundle=code=>({code,media_type:8,user:{username},carousel_media_count:4,carousel_media:[1,2,3,4].map(n=>image(code,n))});
const posts=Array.from({length:39},(_,i)=>'TEST_'+String(i+1).padStart(2,'0'));
const anchors=posts.map((code,i)=>{
  const a={href:base+'/'+username+'/p/'+code+'/',closest:()=>null,
    querySelector:s=>s==='img'?{src:src(code,'thumb'),naturalWidth:240,naturalHeight:240}:null};
  if(i<5)a.__reactFiber$abcd={memoizedProps:{media:bundle(code)}};
  return a;
});
const scroll={scrollTop:0,scrollHeight:2100,clientHeight:800,scrollTo({top}){this.scrollTop=Math.min(top,1300)}};
const profileDoc={scrollingElement:scroll,querySelector:()=>({querySelectorAll:()=>anchors.slice(0,scroll.scrollTop<500?12:scroll.scrollTop<1000?24:39)}),querySelectorAll:()=>[]};
const box=(left=5,top=15,width=600,height=720)=>({left,top,width,height,right:left+width,bottom:top+height});
function postPage(code){
 let pos=0;
 const n=+code.slice(-2),bad=mockFail&&n>=6&&n<=8, direct=n%3===0&&!bad;
 const media=n===10?['photo','video','photo']:['photo'];
 const rail={children:media.map(()=>({tagName:'LI'}))};
 const art={innerText:rate?'Please wait a few minutes before you try again.':'caption',
   querySelector:s=>s==='article'?art:s==='time[datetime]'?{dateTime:'2026-01-20T00:00:00Z'}:null,
   querySelectorAll:s=>{
     if(s==='script[type="application/json"]')return direct?[{textContent:JSON.stringify({data:{items:[bundle(code)]}})}]:[];
     if(bad || rate)return [];
     if(s==='img,video'||s==='img,video,li') {
      const li=rail.children[pos];li.parentElement=rail;li.getAttribute=()=>null;li.querySelector=()=>null;
      return [{tagName:'IMG',src:src(code,'bad_avatar'),closest:()=>null,getBoundingClientRect:()=>box(6,6,36,36)},
      {tagName:'IMG',src:src(code,'bad_recommended'),closest:k=>k==='a[href]'?{pathname:'/p/another/'}:null,getBoundingClientRect:()=>box(1,1,800,800)},
      {tagName:media[pos]==='video'?'VIDEO':'IMG',src:src(code,pos+1),currentSrc:src(code,pos+1),parentElement:art,naturalWidth:1080,naturalHeight:1350,
       closest:s=>s==='li'&&media.length>1?li:null,getBoundingClientRect:()=>box()}];
     }
     if(s==='button,[role="button"]' && pos<media.length-1) return [
       {getAttribute:k=>k==='aria-label'?'Like':null,closest:()=>null,getBoundingClientRect:()=>box(550,350,24,24),matches:()=>false,querySelector:()=>null,click:()=>assert.fail('wrong click')},
       {getAttribute:k=>k==='aria-label'?'下一张':null,closest:()=>null,getBoundingClientRect:()=>box(550,350,24,24),matches:()=>false,querySelector:()=>null,click:()=>pos++}];
     return [];
   }};
 return {querySelector:()=>art,querySelectorAll:s=>art.querySelectorAll(s)};
}
const injected=(func,doc,loc,args)=>Function('document','location','innerWidth','innerHeight','getComputedStyle','return ('+func.toString()+')')(doc,loc,1380,920,()=>({visibility:'visible'}))(...args);
const p=await injected(readGrid,profileDoc,profile,[username,'scan',[]]);
assert.equal(p.items.length,12);
assert.equal(p.items.filter(x=>unpack(x).missing===0).length,5);
assert.equal(injected(liveSlide,postPage('TEST_11'),new URL(base+'/p/TEST_12/'),['TEST_11']).wait,true);
assert.match(injected(liveSlide,postPage('TEST_11'),new URL(base+'/challenge/'),['TEST_11']).halt,/verification/);
let clock=100000;Date.now=()=>clock;
globalThis.setTimeout=(cb,ms)=>{clock+=ms;queueMicrotask(cb)};
let hist=new Map(),store={},downloaded=[],opened=[],created=0,removed=0;
for(let i=0;i<5;i++)for(let j=1;j<=4;j++){
 const id=hist.size+1;store['photo:'+username+':'+posts[i]+'_0'+j]=id;
 hist.set(id,{filename:'D:/Downloads/IG Photos/@'+username+'/old.jpg',state:'complete',exists:true});
}
async function run(stop=false){
 const nodes={saved:{textContent:'0'}};let promise,aux,doc;
 globalThis.window={};
 globalThis.document={getElementById:id=>nodes[id]??={textContent:'0',append(){}},createElement:()=>({append(){}})};
 globalThis.location=new URL('chrome-extension://abc/task.html?user='+username+'&id=1');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:(key,opts,cb)=>promise=cb(true)}}});
 const nav=url=>{const c=new URL(url).pathname.split('/')[2];opened.push(c);doc=postPage(c);return aux={id:99,url,status:'complete'}};
 globalThis.chrome={tabs:{
   create:async({url})=>{created++;return nav(url)},
   get:async id=>{assert.equal(id,99);return aux},
   update:async(id,opts)=>{assert.equal(id,99);return opts.url?nav(opts.url):aux},
   remove:async id=>{assert.equal(id,99);removed++;aux=null}
 },scripting:{executeScript:async({target,world,func,args})=>{
   const result=target.tabId===1 ? await injected(func,profileDoc,profile,args) : await injected(func,doc,new URL(aux.url),args);
   return [{result:JSON.parse(JSON.stringify(result))}];
 }},storage:{local:{get:async k=>({[k]:store[k]}),set:async kv=>Object.assign(store,kv)}},
 downloads:{search:async({id})=>[hist.get(id)],download:async({filename,url})=>{
   assert.ok(!url.includes('bad_')&&!url.includes('thumb'));
   downloaded.push(filename); const id=hist.size+1;hist.set(id,{filename:'D:/Downloads/'+(flatten?filename.split('/').pop():filename),exists:true,state:'complete',fileSize:100,mime:'image/jpeg'});
   if(stop){stop=false;nodes.stop.onclick();}
   return id;
 }}};
 const finish=async()=>{await promise.catch(()=>{});await new Promise(r=>setImmediate(r))};
 await import('../task.js?'+Math.random());await new Promise(r=>setImmediate(r));await nodes.standard.onclick();await finish();
 return {nodes,finish};
}
const {nodes,finish}=await run();
console.log(nodes.status.textContent,nodes.diag.textContent,nodes.saved.textContent,opened.length);
assert.equal(+nodes.posts.textContent,39);
assert.equal(+nodes.skip.textContent,20);
assert.equal(+nodes.errors.textContent,3);
assert.equal(created,1);assert.equal(removed,1);
assert.deepEqual(opened,posts.slice(5));
assert.ok(downloaded.find(f=>f.includes('TEST_10_03')));
assert.ok(!downloaded.find(f=>f.includes('TEST_10_02')));
assert.equal(nodes.retry.hidden,false);
console.log('PASS 39 posts, 20 old photos skipped, 34 individual posts visited despite 3 initial failures; album and video positions, no avatar/recommended images');
opened=[];mockFail=false;nodes.retry.onclick();await finish();
assert.deepEqual(opened,posts.slice(5,8));
assert.match(nodes.diag.textContent,/Incomplete · 0/);
assert.equal(nodes.retry.hidden,true);
console.log('PASS retry only unresolved, one dedicated tab per run');
opened=[];const again=await run();assert.equal(+again.nodes.saved.textContent,0);assert.equal(+again.nodes.skip.textContent,hist.size);
rate=true;opened=[];const halted=await run();assert.equal(opened.length,1);assert.match(halted.nodes.status.textContent,/limited/);
rate=false;hist.get(1).exists=false;const halted2=await run(true);assert.match(halted2.nodes.status.textContent,/Stopped/);
halted2.nodes.resume.onclick();await halted2.finish();assert.equal(+halted2.nodes.posts.textContent,39);
console.log('PASS rerun, stop/resume, rate warning, correct post verification');

const oldKey='photo:'+username+':TEST_01_01';
hist.get(store[oldKey]).filename='D:/Downloads/file.jpg';
const repair=await run();
assert.equal(+repair.nodes.saved.textContent,1);
const correctId=store[oldKey];
hist.get(correctId).exists=false;
flatten=true;
const before=downloaded.length;
const flat=await run();
assert.match(flat.nodes.status.textContent,/changed the download folder/);
assert.equal(downloaded.length,before+1);
assert.equal(+flat.nodes.saved.textContent,0);
assert.equal(store[oldKey],correctId);
console.log('PASS legacy misplaced file is retried, flattened path stops the scan, no false success');
