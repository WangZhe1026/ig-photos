export function profile(str) {
  try {
    const u = new URL(str);
    if (!/^https:\/\/(?:www\.)?instagram\.com$/.test(u.origin)) return null;
    const name = u.pathname.match(/^\/([a-z0-9_.]{1,30})\/?$/i)?.[1].toLowerCase();
    if (!name || name.endsWith('.') || name.includes('..')) return null;
    if ('explore p reel reels accounts stories about legal direct tv developer challenge web api graphql'.split(' ').includes(name)) return null;
    return name;
  } catch { return null; }
}

function validImage(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      /(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(u.hostname) &&
      /\.(jpe?g|png|webp|avif|heic)$/i.test(u.pathname);
  } catch { return false; }
}

export function unpack(post) {
  const files = [];
  if (post.mismatch || !/^[\w-]{1,60}$/.test(post.code || '') || !post.parts?.length)
    return {files,missing:1};
  let missing = Math.max(0,(Number(post.count) || 0) - post.parts.length);
  const date = new Date(Number(post.time) * 1000);
  const stamp = Number.isFinite(date.getTime()) ? date.toISOString().slice(0,10) : 'undated';
  const size = c => (Number(c.width) * Number(c.height)) || 0;
  post.parts.forEach((m,i)=>{
    if (m.video) return;
    const best = (Array.isArray(m.images) ? m.images : []).filter(c=>validImage(c?.url)).sort((a,b)=>size(b)-size(a))[0];
    if (!best) { missing++; return; }
    const key = post.code + '_' + String(i+1).padStart(2,'0');
    const ext = new URL(best.url).pathname.split('.').pop().toLowerCase();
    files.push({key, url:best.url, filename:stamp + '_' + key + '.' + ext});
  });
  return {files,missing};
}
