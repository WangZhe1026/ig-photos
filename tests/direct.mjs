import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const image=await readFile(new URL('../icon32.png',import.meta.url));
let dialog=0,scans=0,task,folderCreated='',written=0;
const events=[];
const root={name:'Camera roll',getDirectoryHandle:async(name,{create})=>{
  assert.equal(create,true);folderCreated=name;
  return {entries:async function*(){},getFileHandle:async(name,opts)=>{
    assert.equal(name,'undated_Sample_01.png');
    if(!opts?.create)throw new DOMException('Missing','NotFoundError');
    return {getFile:async()=>({size:written}),createWritable:async()=>({
      write:async blob=>{written=blob.size},close:async()=>{}
    })};
  }};
}};
const nodes={};
globalThis.window={showDirectoryPicker:async opts=>{dialog++;assert.equal(opts.mode,'readwrite');return root;}};
globalThis.location=new URL('chrome-extension://test/task.html?user=example&id=11');
globalThis.document={getElementById:id=>nodes[id]??={textContent:'0'}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:(_key,_opts,cb)=>task=cb(true)}}});
globalThis.chrome={downloads:{download:()=>assert.fail('Incorrect fallback')},
  scripting:{executeScript:async({args})=>{
    events.push(args[1]);
    const items=scans++===1?[{code:'Sample',parts:[{images:[{url:'https://s.cdninstagram.com/a.jpg'}]}]}]:[];
    return [{result:{items,visible:1,moved:false}}];
  }}
};
globalThis.fetch=async()=>new Response(image,{headers:{'content-type':'image/png'}});
let now=100000;
Date.now=()=>now;
globalThis.setTimeout=(f,ms)=>{now+=ms;queueMicrotask(f)};
await import('../task.js');
await new Promise(r=>setImmediate(r));
assert.equal(events.length,0);
await nodes.pick.onclick();
await task;
assert.equal(folderCreated,'@example');
assert.equal(dialog,1);
assert.equal(written,image.byteLength);
assert.equal(+nodes.saved.textContent,1);
assert.match(nodes.path.textContent,/Camera roll \/ @example/);
console.log('PASS direct folder selection, verified image write, no browser download');
