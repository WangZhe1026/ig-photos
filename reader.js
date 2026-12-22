// A live DOM, restricted to the requested profile or exact individual post.
export async function readGrid(user, action, known = [], detail = '') {
  const one=action==='detail';
  const path=location.pathname.match(/^\/(?:[a-zA-Z0-9_.]+\/)?(?:p|reel|tv)\/([\w-]{1,60})\/?$/);
  if (!/^https:\/\/(?:www\.)?instagram\.com$/.test(location.origin) ||
      (one ? (!path || path[1] !== detail) : location.pathname.toLowerCase().replace(/\/$/, '') !== '/' + user))
    return {error:'The page changed. Return to the original profile.'};
  const grid = document.querySelector('main, [role="main"]') || document;
  const root=document,links = new Map(), done = new Set(known);
  if (one) {
    const a=grid.querySelector('article') || grid;
    links.set(detail,{a,reel:false});
  } else {
    for (const a of grid.querySelectorAll('a[href]')) {
      const u = new URL(a.href,location.href);
      if (u.origin!==location.origin) continue;
      const m = u.pathname.match(/^\/(?:([a-z0-9_.]+)\/)?(p|reel|tv)\/([\w-]{1,60})\/?$/i);
      if (!m || m[1] && m[1].toLowerCase()!==user || a.closest('aside,nav,[role="dialog"]')) continue;
      if (!links.has(m[3])) links.set(m[3], {a,reel:m[2]!=='p'});
    }
    const first = links.values().next().value?.a;
    let scroller = document.scrollingElement || document.documentElement;
    for (let node=first?.parentElement; node && node!==document.body; node=node.parentElement) {
      if (node.scrollHeight > node.clientHeight+50 && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
        scroller=node;break;
      }
    }
    if (action==='top') {
      scroller.scrollTo({top:0,behavior:'instant'});
      return {ok:true};
    }
    if (action==='down') {
      const start=scroller.scrollTop;
      const height=scroller.clientHeight || innerHeight;
      const step=Math.max(350,Math.round(height*0.88));
      scroller.scrollTo({top:start+step,behavior:'instant'});
      return {atBottom:scroller.scrollTop+height>=scroller.scrollHeight-8,
              moved:Math.abs(scroller.scrollTop-start)>1};
    }
  }

  const wanted = new Set([...links.keys()].filter(c=>!done.has(c)));
  const found=new Map();
  const picture = m=>{
    const video = Number(m?.media_type)===2 || !!m?.is_video || !!m?.video_versions?.length ||
      !!m?.video_url || /GraphVideo/i.test(m?.__typename || '');
    const images = [];
    if (!video) {
      const rows = [m?.image_versions2?.candidates, m?.display_resources, m?.image_versions?.candidates];
      for (const row of rows) if (Array.isArray(row)) {
        for (const c of row.slice(0,32)) {
          if (typeof (c?.url || c?.src)==='string') images.push({url:c.url||c.src,
            width:Number(c.width || c.config_width)||0,height:Number(c.height || c.config_height)||0});
        }
      }
      if (typeof m?.display_url==='string') images.push({url:m.display_url,
        width:Number(m.dimensions?.width)||0,height:Number(m.dimensions?.height)||0});
    }
    return {video,images};
  };
  function consider(p) {
    const code=p.code || p.shortcode;
    if (!wanted.has(code)) return;
    const owner=(p.user?.username || p.owner?.username || '').toLowerCase();
    if (!one && owner && owner!==user && !(p.coauthor_producers || []).some?.(a=>a?.username?.toLowerCase()===user)) return;
    const children=p.carousel_media || p.edge_sidecar_to_children?.edges?.map(e=>e.node) ||
      p.carousel_media_connection?.edges?.map(e=>e.node);
    const count=Number(p.carousel_media_count || p.edge_sidecar_to_children?.count || 0);
    const multiple=Number(p.media_type)===8 || count>1 || /Sidecar/.test(p.__typename || '');
    const parts=(Array.isArray(children) && children.length ? children : multiple ? [] : [p]).slice(0,35).map(picture);
    const useful=parts.filter(x=>x.video||x.images.length).length;
    const score=useful*1000+parts.reduce((n,x)=>n+x.images.length,0)+(owner?1:0);
    if (!useful || score<=(found.get(code)?.score || 0)) return;
    found.set(code,{code,time:Number(p.taken_at || p.taken_at_timestamp) || undefined,
      count:Math.min(35,count || parts.length),parts,score});
  }

  // Search data records only, skipping DOM nodes, functions, getters and unrelated fiber links.
  function visit(obj,depth,budget,seen) {
    if (!obj || typeof obj!=='object'||depth<0||budget.n<=0||seen.has(obj)) return;
    if (obj.nodeType || obj===globalThis) return;
    seen.add(obj); budget.n--;
    try { if (obj.code || obj.shortcode) consider(obj); } catch {}
    if (!depth) return;
    for (const k of Object.keys(obj)) {
      if (budget.n<=0) break;
      if (['_owner','return','alternate','stateNode','sibling','ref','_store','dependencies','context','environment','__parent'].includes(k)) continue;
      const v=Object.getOwnPropertyDescriptor(obj,k)?.value;
      if (v && typeof v==='object') visit(v,depth-1,budget,seen);
    }
  }
  if (wanted.size) {
    for (const script of root.querySelectorAll('script[type="application/json"]')) {
      const s=script.textContent;
      if (!s || !/image_versions2|display_url|carousel_media|GraphVideo/.test(s)) continue;
      if (![...wanted].some(code=>s.includes(code))) continue;
      try { visit(JSON.parse(s),65,{n:100000},new WeakSet()); } catch {}
    }
  }
  const items=[];
  for (const code of wanted) {
    const link=links.get(code);
    if (link?.reel) { items.push({code,parts:[{video:true,images:[]}],count:1});continue; }
    if (link) {
      const seen = new WeakSet();
      const a=link.a, img=a.querySelector('img');
      const nodes=[a,img,a.parentElement];
      if(one) nodes.push(...[...a.querySelectorAll('img,video,li')].slice(0,18));
      for (const el of nodes) {
        if (!el) continue;
        try {
          const keys = Object.keys(el);
          const props = el[keys.find(k=>k.startsWith('__reactProps$'))];
          visit(props,6,{n:160},seen);
          let f = el[keys.find(k=>k.startsWith('__reactFiber$'))];
          for(let i=0;f && i<26;i++,f=f.return) {
            visit(f.memoizedProps,6,{n:220},seen);
            visit(f.memoizedState,5,{n:160},seen);
          }
        } catch {}
      }
    }
    const best=found.get(code);
    if (best) delete best.score;
    const result=best || {code,parts:[],count:1};
    const img=link?.a.querySelector('img');
    if (!one && img && !best && !link.a.querySelector('video')) {
      result.preview=[{url:img.currentSrc||img.src,width:img.naturalWidth,height:img.naturalHeight}];
      for (const pair of (img.srcset || '').split(',')) {
        const [url,w] = pair.trim().split(/\s+/);
        if (url && w?.endsWith('w')) result.preview.push({url,width:parseInt(w),height:parseInt(w)});
      }
    }
    if (!one && link && link.a.querySelector('svg[aria-label*="Carousel" i],svg[aria-label*="轮播"],svg[aria-label*="多张"],svg[aria-label*="Carrousel" i]')) {
      result.count=Math.max(2,result.count);
    }
    items.push(result);
  }
  return {items, visible:links.size};
}
