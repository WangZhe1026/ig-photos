import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, readdir, stat, rm, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {accountName,correctFolder,destinationPath,directoryWriter} from '../destination.js';

// Adapter for the File System Access handles. File writes go to a temporary directory.
class Directory {
  constructor(path) {this.path=path;}
  async getDirectoryHandle(name,{create}) {
    assert(!/[\\/]/.test(name));
    const path=join(this.path,name);
    if(create)await mkdir(path,{recursive:true});
    return new Directory(path);
  }
  async *entries() {
    for (const row of await readdir(this.path,{withFileTypes:true}))
      yield [row.name,{kind:row.isFile()?'file':'directory'}];
  }
  async getFileHandle(name,{create}={}) {
    assert(!/[\\/]/.test(name));
    const path=join(this.path,name);
    try{await stat(path);}catch(e){
      if(!create)throw new DOMException('Not found','NotFoundError');
      await writeFile(path,'',{flag:'wx'});
    }
    return {getFile:()=>stat(path),createWritable:async()=>{
      let data;
      return {write:async blob=>{data=Buffer.from(await blob.arrayBuffer());},
        close:()=>writeFile(path,data),abort:async()=>{}};
    }};
  }
}
const folder=await mkdtemp(join(tmpdir(),'ig-photos-'));
const root=new Directory(folder);
const file={filename:'2026-06-10_Aa_bb-1_01.jpg',url:'https://media.cdninstagram.com/test.jpg'};
const url=file.url;
const bytes=await readFile(new URL('../icon16.png',import.meta.url));
const png=file.filename.replace('jpg','png');
const preview={...file,filename:'previews/'+file.filename};
const oldFetch=globalThis.fetch;
let requests=0;
globalThis.fetch=async (url,opts)=>{
  assert.equal(opts.credentials,'omit');
  requests++;
  return new Response(bytes,{headers:{'content-type':'image/png'}});
};
try {
  for(const n of ['..','foo/other','bad\\name','a..b','alice.','@a'])assert.throws(()=>accountName(n));
  for(const n of ['../bad.jpg','/bad.jpg','previews/../../a.png','a/b.jpeg'])assert.throws(()=>destinationPath('a',n));
  const planned=destinationPath('alice',file.filename);
  assert.equal(planned,'IG Photos/@alice/'+file.filename);
  assert(correctFolder('C:/Users/Test/Downloads/'+planned,planned));
  assert(correctFolder(('D:/Downloads/'+planned).replaceAll('/','\\'),planned));
  assert(!correctFolder('/Downloads/'+file.filename,planned));
  assert(!correctFolder('/Downloads/IG Photos/@bob/'+file.filename,planned));
  assert(!correctFolder('/Downloads/IG Photos/@alice/previews/'+file.filename,planned));
  await writeFile(join(folder,file.filename),'old root file');
  const save=await directoryWriter(root,'alice');
  assert.equal(await save(file),'saved');
  assert.deepEqual(await readFile(join(folder,'@alice',png)),bytes);
  assert.equal(await readFile(join(folder,file.filename),'utf8'),'old root file');
  assert.equal(await save(file),'skip');
  const rerun=await directoryWriter(root,'alice');
  assert.equal(await rerun({...file,filename:file.filename.replace('2026-06-10','undated')}),'skip');
  assert.equal(requests,1);
  assert.equal(await rerun(preview),'saved');
  assert.deepEqual(await readFile(join(folder,'@alice','previews',png)),bytes);
  await unlink(join(folder,'@alice',png));
  assert.equal(await rerun(file),'saved');
  const other=await directoryWriter(root,'bob.smith');
  assert.equal(await other(file),'saved');
  assert.deepEqual(await readFile(join(folder,'@bob.smith',png)),bytes);
  assert.deepEqual((await readdir(folder)).sort(),[file.filename,'@alice','@bob.smith'].sort());
  const next={filename:'undated_Other_02.jpg',url};
  await assert.rejects(()=>other({...next,url:'https://cdninstagram.com.example.org/bad.jpg'}),/Unexpected/);
  globalThis.fetch=async()=>new Response('<html>login</html>',{headers:{'content-type':'text/html'}});
  await assert.rejects(()=>other(next),/unsupported/);
  globalThis.fetch=async()=>new Response('',{status:429});
  await assert.rejects(()=>other(next),err=>err.halt===true);
  console.log('PASS account isolation, real disk writes, previews, legacy root file, duplicate detection, deletion, invalid paths and responses');
} finally {
  globalThis.fetch=oldFetch;
  await rm(folder,{recursive:true,force:true});
}
