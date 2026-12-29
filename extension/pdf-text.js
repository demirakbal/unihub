// Some TeX PDFs expose character codes as Latin text instead of Unicode math.
// These are the glyphs in the TeX-matha encoding, never global replacements.
const mathA=new Map(Object.entries({
 'ă':'<','ą':'>','Ñ':'→','ě':'≥','`':'+','“':'=',p:'(',q:')',
 'ď':'≤',P:'∈',t:'{',u:'}','´':'−','¨':'⋅','|':'|','‹':'⋆',
 '@':'∀',z:'∖',Y:'∪',X:'∩','«':'≈','»':'≃','?':'√','1':'′',
 r:'[',s:']','{':'/','ˆ':'×','˝':'∘',b:'⊗','‘':'⊕','˘':'±',
 '8':'∞',B:'∂','2':'″','˚':'∗','Ď':'⊆',H:'∅',R:'∉','^':'∧',
 'ô':'⇔','‚':'•','Ó':'↓',a:'⊖','_':'∨','ù':'≡','ñ':'⇒','Ě':'⊇','„':'∼','‰':'≠'
}));
// Preserve recognizable large operators for search. The page image is still
// required to disambiguate limits, alignment and multi-line expressions.
const mathX=new Map(Object.entries({
 'ř':'∑','ÿ':'∑','ż':'∫','ş':'∫','ś':'∏',a:'√','ď':'⋃','č':'⋂',
 '„':'[','ȷ':']','»':'⌈','–':'⌊',fi:'⌉',fl:'⌋','«':'[',ff:']',
 '␣':'{','(':'}','ˆ':'(','˙':')','”':'[','ı':']','´':'(','¯':')'
}));
export const PDF_TEXT_VERSION='unihub-pdf-v2';
const suspect=/[‰ěďăąĎĚÑřż]|\bp\s+\S{1,15}\s+q\b|\s[“´]\s|\uFFFD|\(cid:\d+\)/u;
export const suspectMath=text=>suspect.test(text);
export function needsPdfRefresh(extraction){
 return extraction?.format==='pdf'&&extraction.engine==='unihub-text-v1'&&
  extraction.segments.some(s=>suspectMath(s.text));
}
export function pdfPageText(items,fontName){
 let text='',lastY=null,requiresVisual=false,math=false;
 for(const item of items){
  if(typeof item.str!=='string')continue;
  const y=item.transform?.[5],font=fontName(item.fontName)?.replace(/^[A-Z]{6}\+/,'');
  let value=item.str;
  if(/^TeX-matha\d+$/.test(font)){
   math=true;
   value=Array.from(value,c=>{
    if(mathA.has(c))return mathA.get(c);
    if(/\s|\p{Sm}/u.test(c))return c;
    requiresVisual=true;return '�';
   }).join('');
  }else if(/^TeX-math/i.test(font)&&value.trim()){
   value=/^TeX-mathx\d+$/.test(font)?value.replace(/fi|fl|ff|\S/gu,c=>mathX.get(c)??'�'):'�';
   requiresVisual=true;
  }else if(!font&&suspect.test(value))requiresVisual=true;
  if(lastY!==null&&Math.abs(y-lastY)>3&&!text.endsWith('\n'))text+='\n';
  text+=value+(item.hasEOL?'\n':' ');lastY=y;
 }
 if(math)text=text.replace(/\b([A-Za-z]) +\( */g,'$1(').replace(/\( +/g,'(').replace(/ +\)/g,')');
 return {text,requiresVisual:requiresVisual||/�|\(cid:\d+\)|[\uE000-\uF8FF]/u.test(text)};
}

// PDF.js resolves embedded font names when it prepares the drawing commands.
// Reuse those names across pages without rasterizing the entire document.
export async function readPdfPage(page,fonts){
 const {items}=await page.getTextContent();
 const ids=new Set(items.map(item=>item.fontName).filter(id=>id&&!fonts.has(id)));
 if(ids.size){
  try{
   if([...ids].some(id=>!page.commonObjs.has(id)))await page.getOperatorList();
   for(const id of ids)if(page.commonObjs.has(id))fonts.set(id,page.commonObjs.get(id)?.name);
  }catch{
   // A damaged drawing must not silently turn an equation into text evidence.
   return {...pdfPageText(items,id=>fonts.get(id)),requiresVisual:true};
  }
 }
 return pdfPageText(items,id=>fonts.get(id));
}
