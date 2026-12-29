const stop=new Set('a an the and or of to in on for from with is are was be does how what why explain me this that'.split(' '));
const irregular={matrices:'matrix',vertices:'vertex',indices:'index',analyses:'analysis'};
function terms(text){return new Set((String(text||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]).filter(t=>!stop.has(t)).map(t=>irregular[t]||(t.length>4&&t.endsWith('s')&&!t.endsWith('ss')?t.slice(0,-1):t)));}
// Expand only aliases explicitly written in the saved notes, not guessed facts.
export function rankBrainEntries(entries,question,{linked=new Set(),limit=8}={}){
 const query=terms(question),aliases=[];
 for(const e of entries)for(const m of ((e.title||'')+' '+(e.content||'')).matchAll(/([\p{L}][\p{L} -]{2,100})\s*\(([A-Z][A-Z0-9]{1,9})\)/gu)){
  const phrase=m[1].trim().split(/\s+/).slice(-m[2].length).join(' '),long=terms(phrase),short=[...terms(m[2])][0];
  if(phrase.split(/\s+/).map(w=>w[0]).join('').toUpperCase()===m[2])aliases.push({long,short});
 }
 for(const {long,short} of aliases)if(query.has(short)||[...long].every(t=>query.has(t))){query.add(short);for(const t of long)query.add(t);}
 const docs=entries.map(e=>({e,heading:terms([e.title,...(e.topics||[]),...(e.weeks||[])].join(' ')),body:terms(e.content)}));
 const frequency=new Map();for(const d of docs)for(const t of new Set([...d.heading,...d.body]))frequency.set(t,(frequency.get(t)||0)+1);
 const scored=docs.map(d=>({e:d.e,score:[...query].reduce((n,t)=>n+(d.heading.has(t)?3:d.body.has(t)?1:0)*Math.log(1+entries.length/(frequency.get(t)||1)),0)+(linked.has(d.e.id)?2:0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
 return scored.slice(0,limit).map(x=>x.e);
}
