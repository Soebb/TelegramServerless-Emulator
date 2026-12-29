function decode(value) {
  try { return decodeURIComponent(value.replace(/\+/g, ' ')); }
  catch { return value; }
}
function normalizePath(path) {
  const parts=[];
  for(const part of path.split('/')) {
    if(!part || part==='.') continue;
    if(part==='..') parts.pop(); else parts.push(part);
  }
  return '/'+parts.join('/');
}
function absoluteParts(value) {
  const match=String(value).match(/^(https?):\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(?:#[^]*)?$/i);
  if(!match) throw new Error('Invalid URL');
  const protocol=match[1].toLowerCase()+':';
  const authority=match[2];
  if(authority.includes('@')) throw new Error('URL credentials are not supported');
  const hostMatch=authority.match(/^([a-z0-9.-]+)(?::(80|443))?$/i);
  if(!hostMatch) throw new Error('Invalid URL host');
  const hostname=hostMatch[1].toLowerCase();
  if(!hostname || hostname.startsWith('.') || hostname.endsWith('.') || hostname.includes('..')) throw new Error('Invalid URL host');
  const pathname=match[3]||'/';
  const search=match[4]||'';
  return {protocol,authority,hostname,pathname,search};
}
export function parseUrl(value, base) {
  value=String(value).trim();
  if(!value) throw new Error('Invalid URL');
  if(value.startsWith('//')) value='https:'+value;
  if(!/^https?:\/\//i.test(value)) {
    if(!base) throw new Error('Absolute URL required');
    const parent=absoluteParts(base);
    if(value.startsWith('/')) value=parent.protocol+'//'+parent.authority+value;
    else if(value.startsWith('?')) value=parent.protocol+'//'+parent.authority+parent.pathname+value;
    else value=parent.protocol+'//'+parent.authority+normalizePath(parent.pathname.slice(0,parent.pathname.lastIndexOf('/')+1)+value);
  }
  const parts=absoluteParts(value);
  const params={
    get(key) {
      for(const item of parts.search.replace(/^\?/,'').split('&')) {
        if(!item) continue;
        const index=item.indexOf('=');
        if(decode(index<0?item:item.slice(0,index))===key) return decode(index<0?'':item.slice(index+1));
      }
      return null;
    },
    set(key,val) {
      const pairs=parts.search.replace(/^\?/,'').split('&').filter(Boolean)
        .filter(item=>decode(item.split('=')[0])!==key);
      pairs.push(encodeURIComponent(key)+'='+encodeURIComponent(String(val)));
      parts.search='?'+pairs.join('&');
    }
  };
  return {
    protocol:parts.protocol, hostname:parts.hostname, pathname:parts.pathname,
    search:parts.search, searchParams:params,
    toString(){return parts.protocol+'//'+parts.authority+parts.pathname+parts.search;}
  };
}
