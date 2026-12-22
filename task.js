import {directoryWriter,accountName,destinationPath,correctFolder,remember} from './destination.js';
import {detailReader} from './detail.js';
import {profile, unpack} from './photos.js';
import {readGrid} from './reader.js';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const user = params.get('user');
const tabId = Number(params.get('id'));

let stopped = false;
const delay = ms => new Promise(r=>setTimeout(r,ms));
const status = msg => $('status').textContent = msg;
const bump = (id,n=1) => $(id).textContent = Number($(id).textContent) + n;
function warn(msg,n=1,code='') {
  bump('errors',n);
  $('errors').className = 'bad';
  $('issues').hidden = false;
  const li = document.createElement('li');
  li.textContent = msg;
  if (/^[\w-]{1,60}$/.test(code)) {
    const a=document.createElement('a');
    a.href='https://www.instagram.com/p/'+code+'/';
    a.textContent=' View post ↗';
    a.rel='noopener noreferrer'; a.target='_blank'; li.append(a);
  }
  $('list').append(li);
}
$('stop').onclick = () => {
  stopped = true;
  $('stop').disabled = true;
  status('Stopping after the current operation…');
};
$('again').onclick = () => location.reload();
let writer=null, parent=null, latestDownload=null;
const options={mode:'readwrite'};
function setup(message) {
  $('setup').hidden=false;
  $('pick').hidden=typeof window.showDirectoryPicker!=='function';
  $('allow').hidden=!parent;
  $('change').hidden=true;
  $('path').textContent='Destination folder · '+accountName(user);
  status(message);
}
async function selectFolder(dir,persist=true) {
  try {
    writer=await directoryWriter(dir,user);
    parent=dir;
    if(persist) await remember(dir).catch(()=>{});
    $('path').textContent=dir.name+' / '+accountName(user)+' /';
    $('setup').hidden=true;
    launch(()=>run(true));
  } catch(e) {setup('Could not create the account folder. Choose another location. '+e.message);}
}
async function initialize() {
  parent=await remember().catch(()=>null);
  if(parent && await parent.queryPermission(options).catch(()=>false)==='granted')
    return selectFolder(parent,false);
  setup(parent?'Grant access to your previous folder or choose a new one.':'Choose where to save your photos.');
}
$('pick').onclick=async()=>{
  try {
    const root=await window.showDirectoryPicker({...options,id:'igphotos',startIn:'downloads'});
    await selectFolder(root);
  } catch(e) {setup(e.name==='AbortError'?'Folder selection canceled.':e.message);}
};
$('allow').onclick=async()=>{
  try {
    if(await parent.requestPermission(options)==='granted')return selectFolder(parent,false);
    setup('Folder access was not granted.');
  } catch(e){setup(e.message);}
};
$('standard').onclick=async()=>{
  writer=null;
  parent=null;
  await remember(null).catch(()=>{});
  $('setup').hidden=true;
  $('path').textContent='Downloads / IG Photos / '+accountName(user)+' /';
  launch(()=>run(true));
};
$('change').onclick=async()=>{
  await remember(null).catch(()=>{});
  location.reload();
};
$('folder').onclick=()=>{if(latestDownload!=null)chrome.downloads.show(latestDownload);};
function showDownload(id) {
  latestDownload=id;
  $('folder').hidden=false;
}


async function save(file) {
  if(writer) {
    const outcome=await writer(file,()=>stopped);
    if(outcome)bump(outcome);
    return;
  }
  const relative=destinationPath(user,file.filename);
  const key = 'photo:' + user + ':' + file.key;
  const old = (await chrome.storage.local.get(key))[key];
  if (old != null) {
    const [record] = await chrome.downloads.search({id:old});
    if (record?.state === 'complete' && record.exists !== false && correctFolder(record.filename,relative)) {
      showDownload(old);
      bump('skip'); return;
    }
  }
  if (stopped) return;
  const id = await chrome.downloads.download({
    url:file.url,filename:relative,saveAs:false,conflictAction:'uniquify'
  });
  for (let i=0;i<240;i++) {
    await delay(500);
    const [d] = await chrome.downloads.search({id});
    if (!d || d.state === 'interrupted') throw Error(d?.error || 'Download interrupted');
    if (d.state === 'complete') {
      if (d.fileSize === 0 || (d.mime && !/^image\//.test(d.mime) && d.mime !== 'application/octet-stream'))
        throw Error('The downloaded file may not be an image');
      showDownload(id);
      if(!correctFolder(d.filename,relative)) {
        const error=Error('The browser changed the download folder. Select Change folder to save directly. The misplaced file was left untouched.');
        error.halt=true;
        throw error;
      }
      bump('saved');
      await chrome.storage.local.set({[key]:id});
      return;
    }
    if (stopped) {
      await chrome.downloads.cancel(id).catch(()=>{});
      return;
    }
  }
  await chrome.downloads.cancel(id).catch(()=>{});
  throw Error('Download timed out. Check your browser for a prompt');
}

const posts=new Set(), previews=new Map(), unresolved=new Map();
let failures=0, gridCount=0, detailCount=0, renderedCount=0, liveId=null;
const reader=detailReader({user,waitFor,stopped:()=>stopped,status,onTab:id=>{
  liveId=id;
  $('live').hidden=id==null;
}});
$('profile').onclick=()=>chrome.tabs.update(tabId,{active:true}).catch(()=>status('The profile tab closed.'));
$('live').onclick=()=>liveId!=null && chrome.tabs.update(liveId,{active:true}).catch(()=>status('The post tab closed.'));
function diagnostics() {
  $('diag').textContent='Grid · '+gridCount+'   /   Post data · '+detailCount+
    '   /   Carousel · '+renderedCount+'   /   Incomplete · '+unresolved.size;
}
async function read(action) {
  const result=await chrome.scripting.executeScript({
    target:{tabId},world:'MAIN',func:readGrid,
    args:[user,action,action==='scan'?[...posts]:[]]
  }).catch(()=>{throw Error('Refresh the profile and click the IG Photos icon again.');});
  const data=result[0]?.result;
  if (!data || data.error) throw Error(data?.error || 'Could not read the page. Check the profile tab.');
  return data;
}
async function waitFor(ms) {
  const end=Date.now()+ms;
  while(!stopped && Date.now()<end)await delay(Math.min(450,end-Date.now()));
}
async function downloadOne(f,code) {
  if(stopped) return;
  status('Saving · '+f.filename);
  try { await save(f); failures = 0; return true; }
  catch(e) {
    warn(f.filename+' · '+e.message,1,code);
    if(e.halt || ['NotAllowedError','NotFoundError','QuotaExceededError','SecurityError'].includes(e.name))throw e;
    if (++failures>=3) throw Error('Three downloads failed in a row. Check your connection and folder permissions.');
    return false;
  }
}
async function processPost(p,retry=false) {
  if (!/^[\w-]{1,60}$/.test(p?.code||'') || (posts.has(p.code)&&!retry)) return;
  let result=unpack(p),reason='',via='grid',failed=false;
  if(result.missing || retry) {
    const response=await reader.get(p);
    if(stopped) return;
    via=response.via;
    reason=response.reason || 'Post data is incomplete';
    const next=response.post && unpack(response.post);
    if(next && (!next.missing || next.files.length>=result.files.length))result=next;
  }
  for (const f of result.files) {
    if(stopped) return;
    if(!await downloadOne(f,p.code))failed=true;
  }
  if(stopped)return;
  if(result.missing) {
    warn(p.code+' · '+reason,result.missing,p.code);
    if(p.preview && result.files.length===0) {
      const preview=unpack({code:p.code,parts:[{images:p.preview}]}).files[0];
      if(preview)previews.set(p.code,{...preview,key:'preview:'+p.code,filename:'previews/'+preview.filename});
    }
  }
  if(failed || result.missing)unresolved.set(p.code,p);
  else {
    unresolved.delete(p.code);previews.delete(p.code);
    if(via==='grid')gridCount++;
    else if(via==='dom')renderedCount++;
    else detailCount++;
  }
  if(!posts.has(p.code)){posts.add(p.code);bump('posts');}
  diagnostics();
}
async function run(reset) {
  if(reset) {
    status('Scrolling to the top…');
    await read('top');
    await waitFor(1100);
  }
  let idle=0,empty=0;
  while (!stopped) {
    status('Reading the profile grid…');
    const data=await read('scan');
    if (stopped) break;
    if(!data.visible) {
      if (++empty>=6) throw Error('No posts found. Check that you are signed in and the profile grid is visible.');
      await waitFor(1500);continue;
    }
    empty=0;
    for (const p of data.items) {
      if(stopped) break;
      await processPost(p);
    }
    if(stopped) break;
    const movement=await read('down');
    if(data.items.length || movement.moved) idle=0;
    else idle++;
    if(idle>=6) {
      status(unresolved.size ? 'No more posts loaded. Incomplete posts · '+unresolved.size+'. Select Retry incomplete posts.' : 'No more posts loaded. If posts are missing, scroll down on the profile and click Continue.');
      return;
    }
    status(idle?'Waiting for more posts ('+idle+'/6)…':'Scrolling through the profile…');
    await waitFor(movement.atBottom || idle ? 2200 : 950);
  }
  status('Stopped. Click Continue to resume.');
}
function launch(job) {
  stopped=false;failures=0;
  $('change').hidden=true;
  $('retry').hidden=true;
  $('stop').disabled=false;
  $('stop').hidden=false;
  $('again').hidden=$('resume').hidden=$('previews').hidden=true;
  navigator.locks.request('ig-photos-task',{ifAvailable:true},async lock=>{
    if (!lock) return status('Another scan is running. Wait for it to finish, then scan again.');
    try { await job(); } finally { await reader.release(); }
  }).catch(e=>status(e.message)).finally(()=>{
    $('change').hidden=false;
    $('stop').hidden=true;
    $('again').hidden=$('resume').hidden=false;
    $('previews').hidden=!previews.size;
    $('retry').hidden=!unresolved.size;
    diagnostics();
  });
}
$('retry').onclick=()=>launch(async()=>{
  for(const p of [...unresolved.values()]) {
    if(stopped) break;
    await processPost(p,true);
  }
  status(stopped?'Retry stopped.':'Retry finished. Incomplete posts · '+unresolved.size+'.');
});
$('resume').onclick=()=>launch(()=>run(false));
$('preview').onclick=()=>launch(async()=>{
  for(const [code,file] of previews) {
    if(stopped) break;
    await downloadOne(file,code);
    if(!stopped&&!failures) previews.delete(code);
  }
  status(stopped?'Preview download stopped.':'Previews saved separately. Check the original posts for missing photos.');
});

if (!user || profile('https://www.instagram.com/'+user+'/') !== user || !Number.isInteger(tabId) || tabId <= 0) {
  $('guide').hidden = false;
} else {
  $('work').hidden = false;
  $('name').textContent = '@' + user;
  document.title = '@'+user+' · IG Photos';
  initialize().catch(e=>setup(e.message));
}
