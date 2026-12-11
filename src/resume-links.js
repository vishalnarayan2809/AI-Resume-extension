// Keep link targets and contact values local; the model never has to recreate these.
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const WEB = /\b(?:https?:\/\/|www\.|(?:github|gitlab|linkedin)\.com\/)[^\s<>|"']+/gi;
const PHONE = /(?:\+\d{1,3}[ .()-]?\d(?:[ .()-]?\d){8,12}|\b\d{10}\b)/g;
const TRAILING = /[.,;:!?\])}]+$/;
const key = (text) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const same = (a,b) => key(a) === key(b);
const lineParts = (value) => value.trim().split(/\s*\|\s*/,2);

export function safeResumeLink(value) {
  if (typeof value!=='string') return '';
  let s=value.trim().replace(TRAILING,'');
  if (/^(?:www\.|(?:github|gitlab|linkedin)\.com\/)/i.test(s)) s='https://'+s;
  if (/^mailto:/i.test(s)) {
    const addr=s.slice(7);
    return /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(addr)?'mailto:'+addr:'';
  }
  if (/^tel:/i.test(s)){
    const number=s.slice(4).replace(/[ .()-]/g,'');
    return /^\+?\d{9,15}$/.test(number)?'tel:'+number:'';
  }
  try {
    const u=new URL(s);
    if ((u.protocol==='https:'||u.protocol==='http:')&&!u.username&&!u.password) return u.href;
  } catch { /* Not an approved link protocol. */ }
  return '';
}

function categorize(href) {
  if (href.startsWith('mailto:')) return {type:'contact',label:href.slice(7)};
  if (href.startsWith('tel:')) return {type:'contact',label:href.slice(4)};
  const u=new URL(href);
  const host=u.hostname.replace(/^www\./,'');
  const parts=u.pathname.split('/').filter(Boolean);
  if ((host==='github.com'||host==='gitlab.com')&&parts.length===1) return {type:'contact',label:host==='github.com'?'GitHub':'GitLab'};
  if ((host==='github.com'||host==='gitlab.com')&&parts.length>=2) {
    let repo=parts[1];
    try { repo=decodeURIComponent(repo); } catch { /* Keep escaped path on malformed encoding. */ }
    return {type:'project',label:repo.replaceAll('-',' ').replace(/\.git$/,'')};
  }
  if ((host==='linkedin.com'||host.endsWith('.linkedin.com'))&&parts[0]==='in') return {type:'contact',label:'LinkedIn'};
  return {type:'contact',label:host};
}

export function parseResumeLinks({profile='',resume='',explicit=''}={}) {
  const contacts=[];const projects=[];const seen=new Set();
  const add=(raw,label='',specified=false)=>{
    const href=safeResumeLink(raw);
    if(!href||seen.has(href))return;
    seen.add(href);
    const guess=categorize(href);
    const displayed=label.trim().slice(0,100);
    const contactLabel=/^(?:email|e-mail|phone|mobile|tel|linkedin|github|gitlab|portfolio|website|personal site|blog|location)$/i.test(displayed);
    const isContact=href.startsWith('mailto:')||href.startsWith('tel:')||contactLabel||(!specified&&guess.type==='contact');
    if(isContact) contacts.push({label:href.startsWith('mailto:')||href.startsWith('tel:')?guess.label:displayed||guess.label,href});
    else projects.push({label:displayed||guess.label,href});
  };
  // Explicit label/URL pairs win over inferred labels.
  for(const line of explicit.split(/\r?\n/)){
    const [label,value]=lineParts(line);
    if(!value) { if(/^https?:\/\/|^www\./i.test(label))add(label); continue; }
    const normalized=/^(?:email|e-mail)$/i.test(label)&&!value.startsWith('mailto:')?'mailto:'+value:
      /^(?:phone|mobile)$/i.test(label)&&!value.startsWith('tel:')?'tel:'+value:value;
    add(normalized,label,true);
  }
  for(const text of [profile,resume]){
    for(const addr of text.match(EMAIL)||[])add('mailto:'+addr);
    // Only treat numeric-looking text in the header or a labeled field as a phone number.
    const lines=text.split(/\r?\n/);
    for(const line of lines.filter((line,i)=>i<4||/\b(?:phone|mobile)\s*:/i.test(line))){
      for(const match of line.match(PHONE)||[])add('tel:'+match);
    }
    let annotationBlock=false;
    for(const [i,line] of lines.entries()) {
      if (/^\s*Links in the original r[eé]sum[eé]:/i.test(line)) annotationBlock=true;
      for(const url of line.match(WEB)||[]) {
        const at=line.indexOf(url);
        const label=line.slice(Math.max(0,at-45),at).match(/\b(Portfolio|GitHub|GitLab|LinkedIn|Website)\s*[:|–—-]?\s*$/i)?.[1]||'';
        const guess=safeResumeLink(url);
        // Unlabeled arbitrary job, certification and other URLs are not contact links.
        if(!guess)continue;
        if(label||i<6||annotationBlock||categorize(guess).type==='project'||/linkedin\.com\/in\//i.test(url))add(url,label);
      }
    }
  }
  return {contacts:contacts.slice(0,8),projects:projects.slice(0,30)};
}

export function stripContactData(value) {
  return value.replace(WEB,'').replace(EMAIL,'').split(/\r?\n/).map((line,i)=>
    i<4||/\b(?:phone|mobile)\s*:/i.test(line)?line.replace(PHONE,''):line).join('\n');
}

export function linkProjects(sections,projectLinks) {
  return sections.map(section=> !/^(?:Selected )?Projects$/i.test(section.title)?section:{
    ...section, title:'Projects', entries:section.entries.map(e=>{
      const title=String(e.title||'').trim();
      const shortTitle=title.split(/\s+[|–—-]\s+|\s+\(/)[0];
      const match=projectLinks.find(p=>same(title,p.label)||same(shortTitle,p.label)||(
        key(p.label).length>=7&&key(title).startsWith(key(p.label))&&
        /^[\s:|–—(-]/u.test(title.slice(p.label.length,p.label.length+1))
      ));
      return match?{...e,href:match.href}:e;
    }),
  });
}

// PDF.js annotation rectangles and text item baselines use the same PDF coordinate space.
export function labelForAnnotation(annotation,items) {
  if(!Array.isArray(annotation.rect)||annotation.rect.length!==4)return '';
  const [x1,y1,x2,y2]=annotation.rect;
  const local=items.filter(t=>{
    const x=t.transform?.[4],y=t.transform?.[5];
    if(!Number.isFinite(x)||!Number.isFinite(y))return false;
    const dy=Math.max(1,Math.min(5,(t.height||0)*0.35));
    return y>=y1-dy&&y<=y2+dy&&Math.min(x+(t.width||0),x2)-Math.max(x,x1)>Math.max(0.5,Math.min(t.width||0,x2-x1)*0.3);
  });
  const label=local.map(t=>t.str).join(' ').trim();
  return label.length<=80?label:'';
}
