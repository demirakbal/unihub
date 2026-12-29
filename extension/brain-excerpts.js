const clean=s=>s.replace(/\s+/gu,' ').trim();

// Select contiguous passages. Prefer whole paragraphs, headings and sentences,
// then whole words for long runs of text. Never insert an ellipsis at a join.
export function excerpt(raw,labels=[]){
 const text=clean(raw);
 if(text.length<=520)return text;
 const ranges=[];
 const boundary=/\n\s*\n|(?<=[.!?])\s+|\n(?=\s*(?:exercise|question|definition|theorem|chapter|example)\b)/gi;
 const stops=[0];let last=0;
 for(const match of raw.matchAll(boundary)){
  const end=stops.at(-1)+clean(raw.slice(last,match.index)).length+1;
  if(end>stops.at(-1)+1)stops.push(end);
  last=match.index+match[0].length;
 }
 stops.push(text.length);
 function take(anchor,budget,exact=false){
  let start=anchor;
  if(!exact){
   const before=stops.findLast(x=>x<=anchor);
   if(anchor-before<budget/2)start=before;
   else start=text.lastIndexOf(' ',anchor)+1;
  }
  const limit=Math.min(text.length,start+budget);
  let end=stops.findLast(x=>x<=limit);
  if(end<=anchor||end-start<budget/2)end=limit===text.length?limit:text.lastIndexOf(' ',limit);
  if(end>start)ranges.push([start,end]);
 }
 if(labels.length){
  for(const label of labels.slice(0,8)){
   const index=text.indexOf(label);
   if(index>=0)take(index,320,true);
  }
 }else{
  take(0,320);
  const focus=text.slice(260).search(/\b(exam|exercise|points|question|definition|objectives?|theorem|example)\b/i);
  take(focus<0?Math.floor(text.length/2):260+focus,260);
  take(text.length-150,220);
 }
 const merged=[];
 for(const [a,b] of ranges.sort((x,y)=>x[0]-y[0])){
  const prev=merged.at(-1);
  if(prev&&a<=prev[1]+1)prev[1]=Math.max(prev[1],b);
  else merged.push([a,b]);
 }
 return merged.map(([a,b])=>text.slice(a,b).trim()).join(' … ');
}
