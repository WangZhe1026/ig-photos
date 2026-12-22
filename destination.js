// Store the selected directory handle in the extension origin. Never store image URLs.
async function preference(value) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('ig-photos', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('preferences');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('preferences', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('preferences');
      const request = value === undefined ? store.get('root') :
        value === null ? store.delete('root') : store.put(value, 'root');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export const remember = preference;
export function accountName(user) {
  if (!/^[a-z0-9_.]{1,30}$/.test(user) || user.includes('..') || user.endsWith('.'))
    throw Error('Invalid profile name.');
  return '@' + user;
}
function parseName(file) {
  const match = /^(previews\/)?((?:undated|\d{4}-\d\d-\d\d)_([\w-]{1,60}_\d{2}))\.(jpe?g|png|webp|avif|heic)$/i.exec(file);
  if (!match) throw Error('Invalid image file name.');
  return { preview:!!match[1], name: match[2]+'.'+match[4], base:match[2], key:match[3] };
}
export function destinationPath(user, filename) {
  parseName(filename);
  return 'IG Photos/' + accountName(user) + '/' + filename;
}
export function correctFolder(actual,relative) {
  const parts=String(actual || '').replaceAll('\\','/').split('/');
  const expected=relative.split('/').slice(0,-1);
  if (!parts.pop() || parts.length<expected.length) return false;
  return parts.slice(-expected.length).join('/')===expected.join('/');
}

const types = {jpeg:'jpg',jpg:'jpg',png:'png',avif:'avif',heic:'heic',webp:'webp'};
async function readImage(url) {
  const u=new URL(url);
  if(u.protocol!=='https:' || u.port || u.username || u.password ||
      !/(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(u.hostname))
    throw Error('Unexpected media host.');
  const res=await fetch(u.href,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
                                signal:AbortSignal.timeout(60000)});
  if(!res.ok) {
    const err=Error('Image request failed (HTTP '+res.status+').');
    if(res.status===429) err.halt=true;
    throw err;
  }
  const blob=await res.blob();
  const ext=blob.type.startsWith('image/') ? types[blob.type.slice(6).toLowerCase()] : null;
  if(!blob.size || !ext || typeof ext!=='string') throw Error('The server returned an empty or unsupported image.');
  return {blob,ext};
}
async function existing(dir,name) {
  try { return await dir.getFileHandle(name); }
  catch(e) { if(e.name==='NotFoundError') return null; throw e; }
}
export async function directoryWriter(root, user) {
  const account=await root.getDirectoryHandle(accountName(user),{create:true});
  const cache=new Map();
  async function folder(preview) {
    if(cache.has(preview))return cache.get(preview);
    const dir=preview?await account.getDirectoryHandle('previews',{create:true}):account;
    const names=new Map();
    for await (const [name,handle] of dir.entries()) {
      if(handle.kind!=='file')continue;
      try { names.set(parseName(name).key,name); } catch { /* Ignore unrelated files. */ }
    }
    const entry={dir,names};
    cache.set(preview,entry);
    return entry;
  }
  return async function write(file,stopped=()=>false) {
    const part=parseName(file.filename);
    const {dir,names}=await folder(part.preview);
    const old=names.get(part.key);
    if(old) {
      const handle=await existing(dir,old);
      if(handle && (await handle.getFile()).size>0)return 'skip';
    }
    if(stopped())return;
    const {blob,ext}=await readImage(file.url);
    if(stopped())return;
    const name=part.base+'.'+ext;
    const prior=await existing(dir,name);
    if(prior && (await prior.getFile()).size>0)return 'skip';
    const handle=prior || await dir.getFileHandle(name,{create:true});
    const stream=await handle.createWritable({keepExistingData:false});
    try {
      await stream.write(blob);
      await stream.close();
    } catch(e) { await stream.abort().catch(()=>{}); throw e; }
    if((await handle.getFile()).size!==blob.size)throw Error('Could not verify the saved file size.');
    names.set(part.key,name);
    return 'saved';
  };
}
