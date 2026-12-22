// Standalone function for chrome.scripting. Operates only on the active post's media.
export function liveSlide(code,advanceFrom='') {
  if (location.origin!=='https://www.instagram.com') return {halt:'The post tab left Instagram.'};
  if (/^\/(accounts\/login|challenge|checkpoint|accounts\/suspended|consent)/.test(location.pathname))
    return {halt:'Instagram requires login or verification. Complete it in the browser and retry.'};
  const match=location.pathname.match(/^\/(?:[\w.]+\/)?(p|tv|reel)\/([\w-]{1,60})\/?$/);
  if(!match || match[2]!==code) return {wait:true};
  if(match[1]!=='p') return {videoOnly:true};
  const main=document.querySelector('main,[role="main"]') || document.body;
  if(!main) return {wait:true};
  const article=main.querySelector('article') || main;
  const msg=(main.innerText||'').slice(0,650);
  if(!article.querySelector('video, img[srcset], ._aagv img') &&
    /please wait a few minutes|we restrict certain activity|try again later|too many requests|稍后再试|请稍等几分钟|操作过于频繁|réessayer plus tard/i.test(msg))
    return {halt:'Instagram requested verification or limited requests. Scan stopped. Try again later.'};
  if(/sorry, this page isn't available|此页面无法访问|此页面不可用|page isn’t available/i.test(msg))
    return {reason:'Post unavailable or deleted'};
  const urlOK=s=>{try{
    const u=new URL(s);
    return u.protocol==='https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(u.hostname)
      && /\.(?:jpe?g|png|avif|webp|heic)$/i.test(u.pathname);
  } catch {return false;}};
  const getImages=el=>{
    const out=[];
    for (const url of [el.currentSrc,el.src]) if(urlOK(url))
      out.push({url,width:el.naturalWidth||0,height:el.naturalHeight||0});
    for(const pair of (el.srcset||'').split(',')) {
      const [url,w]=pair.trim().split(/\s+/);
      if(urlOK(url)) {
        const width=w?.endsWith('w')?parseInt(w):Math.round((parseFloat(w)||1)*(el.naturalWidth||0));
        out.push({url,width,height:Math.round(width*(el.naturalHeight||1)/(el.naturalWidth||1))});
      }
    }
    return out;
  };
  const rect=e=>e.getBoundingClientRect();
  const list=[];
  for(const el of article.querySelectorAll('img,video')) {
    if(el.closest('aside,header,nav,footer,[role="menu"]')) continue;
    const anchor=el.closest('a[href]');
    if(anchor && !anchor.pathname?.split('/').includes(code)) continue;
    if(/profile picture|profil(e)? photo|头像|photo de profil/i.test(el.alt||''))continue;
    const r=rect(el);
    if(r.width<138 || r.height<88 || r.bottom<0 || r.top>innerHeight || r.right<=0 || r.left>=innerWidth) continue;
    if(getComputedStyle(el).visibility==='hidden')continue;
    const video=el.tagName==='VIDEO';
    const images=video?[]:getImages(el);
    if(!video && !images.length)continue;
    let x1=Math.max(0,r.left),x2=Math.min(innerWidth,r.right),y1=Math.max(0,r.top),y2=Math.min(innerHeight,r.bottom);
    let clip=null;
    for(let v=el.parentElement;v&&v!==article;v=v.parentElement) {
      const css=getComputedStyle(v),box=rect(v);
      if(box.width>0 && /hidden|clip|scroll|auto/.test(css.overflowX)) {
        x1=Math.max(x1,box.left); x2=Math.min(x2,box.right);
        if(!clip && box.width>=r.width*.7)clip=v;
      }
      if(box.height>0 && /hidden|clip|scroll|auto/.test(css.overflowY)) {
        y1=Math.max(y1,box.top);y2=Math.min(y2,box.bottom);
      }
    }
    if(x2-x1<r.width*.4 || y2-y1<40)continue;
    const score=(x2-x1)*(y2-y1)*(video?1.25:1);
    list.push({el,r,video,images,score,clip});
  }
  list.sort((a,b)=>b.score-a.score);
  if(!list.length) return {wait:true};
  const {el,r,images,video}=list[0];
  const li=el.closest('li');
  const rail=li?.parentElement;
  const slides=rail ? [...rail.children].filter(c=>c.tagName==='LI') : [];
  const isVideo=video || !!(li && li.querySelector('video'));
  const position=new URL(location.href).searchParams.get('img_index');
  const index=Number(position||li?.getAttribute('aria-posinset')||0);
  const slideCount=Number(li?.getAttribute('aria-setsize')||0);
  let total=slideCount>0 && slideCount<=35 ? slideCount : 0;
  const parsed=Date.parse(article.querySelector('time[datetime]')?.dateTime||'');
  const time=Number.isFinite(parsed)?Math.round(parsed/1000):undefined;
  const key=isVideo ? 'video:'+(el.currentSrc||el.poster||el.src||'')+':'+(li?.style?.transform||'') :
    new URL(images[0].url).pathname;
  let button=null;
  const nextRE=/^((?:go to )?next(?: slide| photo| image| item)?|suivant(?:e)?|下一[张页個个幅]|下一張|下一张照片|下一张图片|向右|下一步|次へ|siguiente|avanti|weiter|다음|próximo)$/i;
  for (const b of article.querySelectorAll('button,[role="button"]')) {
    if(b.disabled || b.getAttribute('aria-disabled')==='true' || b.closest('header,footer,aside,nav,a[href]')) continue;
    const box=rect(b);
    const cx=box.left+box.width/2,cy=box.top+box.height/2;
    if(!box.width||!box.height||box.width>140||box.height>145||
        cx<r.left+r.width*.58 || cx>r.right+14 || Math.abs(cy-(r.top+r.height/2))>r.height*.32) continue;
    const name=(b.getAttribute('aria-label')||b.querySelector('[aria-label]')?.getAttribute('aria-label')||b.title||b.textContent||'').trim();
    const arrow=b.matches('._afxw,.coreSpriteRightChevron')||b.querySelector('.coreSpriteRightChevron,._afxw');
    if(nextRE.test(name) || (arrow && !name && li)) {button=b;break;}
  }
  const multiple=!!button||!!li&&slides.length>1||total>1||index>1;
  const result={part:{video:isVideo,images:isVideo?[]:images},key,index,total,time,
    multiple,next:!!button,positionHint:li ? slides.indexOf(li) : -1};
  if(advanceFrom && advanceFrom===key && button) {button.click();result.clicked=true;}
  return result;
}
