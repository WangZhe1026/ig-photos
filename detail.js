import {readGrid} from './reader.js';
import {liveSlide} from './live.js';
import {unpack} from './photos.js';

const root='https://www.instagram.com/';
function owned(url,code) {
  try {
    const u=new URL(url);
    return u.origin==='https://www.instagram.com' &&
      u.pathname.match(/^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]{1,60})\/?$/)?.[1]===code;
  } catch {return false;}
}
export function detailReader({user,waitFor,stopped,status,onTab}) {
  let tab=null,current='',lastStarted=0;
  async function release() {
    const id=tab,expected=current;
    tab=null;onTab(null);
    if (id==null) return;
    const t=await chrome.tabs.get(id).catch(()=>null);
    if (t && owned(t.pendingUrl||t.url,expected)) await chrome.tabs.remove(id).catch(()=>{});
  }
  async function open(code) {
    await waitFor(Math.max(0,5500-(Date.now()-lastStarted)));
    if(stopped()) return false;
    const url=root+'p/'+code+'/';
    let old=tab!=null ? await chrome.tabs.get(tab).catch(()=>null):null;
    if(old && !owned(old.pendingUrl||old.url,current)) {
      tab=null;onTab(null);
      throw Error('The post tab left the requested post. Check for a login or verification prompt, then click Continue.');
    }
    lastStarted=Date.now();
    if(old) await chrome.tabs.update(tab,{url});
    else {
      const created=await chrome.tabs.create({url,active:false});
      tab=created.id;onTab(tab);
      await chrome.tabs.update(tab,{muted:true}).catch(()=>{});
    }
    current=code;
    for(let i=0;i<34&&!stopped();i++) {
      await waitFor(550);
      const t=await chrome.tabs.get(tab).catch(()=>null);
      if(!t)throw Error('The post tab closed. Click Continue to resume.');
      if(t.status==='complete' && !t.pendingUrl) {
        if(!owned(t.url,code)) {
          if(i<3)continue;
          if(!t.url)throw Error('Allow IG Photos to access www.instagram.com in your extension settings and try again.');
          throw Error('The post redirected. Check for a login or verification prompt.');
        }
        return true;
      }
      if(i>=10 && owned(t.url,code) && !t.pendingUrl)return true;
    }
    return false;
  }
  async function execute(func,args,world='ISOLATED') {
    try {
      const [res]=await chrome.scripting.executeScript({target:{tabId:tab},world,func,args});
      if(!res?.result) return {wait:true};
      return res.result;
    } catch {
      const t=await chrome.tabs.get(tab).catch(()=>null);
      if(!t || !owned(t.url,current)) throw Error('The post tab closed or redirected. Check Instagram for a login or verification prompt.');
      return {wait:true};
    }
  }
  async function get(p) {
    const code=p.code;
    if(!/^[\w-]{1,60}$/.test(code))return {reason:'Invalid post ID'};
    status('Opening post · '+code);
    if(!await open(code))return {reason:'The post took too long to open'};
    let shot, expected=p.count||1;
    for(let i=0;i<15&&!stopped();i++) {
      shot=await execute(liveSlide,[code]);
      if(shot.halt)throw Error(shot.halt);
      if(shot.reason)return {reason:shot.reason};
      if(shot.videoOnly)return {post:{code,count:1,parts:[{video:true,images:[]}]},via:'data'};
      if([0,2,5,11].includes(i)) {
        const direct=await execute(readGrid,[user,'detail',[],code],'MAIN');
        const meta=direct.items?.find(x=>x.code===code);
        if(meta) {
          expected=Math.max(expected,meta.count||0);
          const full=unpack(meta);
          if((i>=2 || meta.parts.length>1) && !full.missing && meta.parts.length>=expected &&
             (!shot.multiple || meta.parts.length>1) && full.files.length>=unpack(p).files.length)
            return {post:meta,via:'data'};
        }
      }
      if(shot.part && i>=2)break;
      await waitFor(650);
    }
    if(!shot?.part || stopped())return {reason:'No full-size image was available'};
    const parts=[],seen=new Set();
    let reason='',time=shot.time||p.time;
    while(!stopped() && parts.length<35) {
      if(seen.has(shot.key)) {reason='The carousel repeated an item';break;}
      if(shot.index>0 && shot.index!==parts.length+1) {reason='The carousel skipped an item';break;}
      seen.add(shot.key);parts.push(shot.part);
      expected=Math.max(expected,shot.total||0,shot.multiple?2:1);
      status('Checking carousel · '+code+' · Item '+parts.length);
      if(!shot.next) {
        if(parts.length<expected) reason='The next carousel button was missing';
        break;
      }
      const clicked=await execute(liveSlide,[code,shot.key]);
      if(clicked.halt)throw Error(clicked.halt);
      if(!clicked.clicked) {reason='The carousel controls changed';break;}
      let next=null;
      for(let j=0;j<10&&!stopped();j++){
        await waitFor(j===0?950:500);
        const sample=await execute(liveSlide,[code]);
        if(sample.halt)throw Error(sample.halt);
        if(sample.part && sample.key!==shot.key) {next=sample;break;}
      }
      if(!next) {reason='The carousel did not advance in time';break;}
      shot=next;
    }
    if(parts.length>=35 && shot.next)reason='Check the remaining slides manually';
    if(!parts.length)return {reason:'No usable photos found'};
    return {post:{code,time,count:Math.max(expected,parts.length+(reason?1:0)),parts},via:'dom',reason};
  }
  return {get,release};
}
