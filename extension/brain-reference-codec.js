// Compact opaque references on the wire only. Originals, document text, images,
// cache keys and every stored source relationship keep their existing identities.
export function compactBrainReferences(data){
 const original=JSON.stringify(data);let prefix='UHREF_';while(original.includes(prefix))prefix+='X';
 const identities=new Set(),fields=new Set(['sourceKey','sourceKeys','versionId','versionIds','unitId','sources','needsReview','entryIds','evidenceIds','reviewedOriginalIds']);
 function collect(value,key=''){
  if(Array.isArray(value)){value.forEach(v=>collect(v,key));return;}
  if(value&&typeof value==='object'){for(const [k,v]of Object.entries(value))collect(v,k);return;}
  if(typeof value==='string'&&(fields.has(key)||(key==='id'&&/^[a-f0-9]{8}-[a-f0-9-]{27}(?::\d+)?$/i.test(value))))identities.add(value);
 }
 collect(data);
 const encode=new Map([...identities].filter(id=>id.length>prefix.length+4).map((id,i)=>[id,prefix+(i+1)]));
 const decode=new Map([...encode].map(([id,alias])=>[alias,id]));
 function pack(value,key=''){
  if(Array.isArray(value))return value.map(v=>pack(v,key));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,pack(v,k)]));
  return typeof value==='string'&&(fields.has(key)||key==='id')?(encode.get(value)||value):value;
 }
 const packed=pack(data),pattern=new RegExp('\\b'+prefix+'[0-9]+\\b','g');
 function expand(value){
  if(Array.isArray(value))return value.map(expand);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,expand(v)]));
  return typeof value==='string'?value.replace(pattern,alias=>decode.get(alias)||alias):value;
 }
 return {data:packed,expand,stats:{references:encode.size,originalCharacters:original.length,transportCharacters:JSON.stringify(packed).length}};
}
