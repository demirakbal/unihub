import {tableActions} from './table-actions.js';
// Declarative chart data only: no model-generated HTML, scripts or remote resources.
const TYPES=new Set(['bar','horizontalBar','line','area','scatter','pie','doughnut']);
const colors=['#426b52','#a25f6b','#527b9b','#967025','#806494','#397f77'].map((fallback,i)=>`var(--chart-color-${i+1}, ${fallback})`);
const short=(value,max=160)=>typeof value==='string'&&value.length<=max;
export function validateCharts(value=[]){
 if(!Array.isArray(value)||value.length>3)throw Error('Invalid chart collection.');
 return value.map(chart=>{
  if(!chart||!TYPES.has(chart.type)||!short(chart.title)||!chart.title.trim()||!short(chart.subtitle??'',300)||!short(chart.xLabel??'')||!short(chart.yLabel??'')||!short(chart.unit??'',40))throw Error('Invalid chart description.');
  const labels=chart.labels??[];
  if(!Array.isArray(labels)||labels.length>100||labels.some(label=>!short(label,100)))throw Error('Invalid chart labels.');
  if(!Array.isArray(chart.series)||!chart.series.length||chart.series.length>6)throw Error('Invalid chart series.');
  const round=['pie','doughnut'].includes(chart.type);
  if(round&&chart.series.length!==1)throw Error('Pie charts need one series.');
  const series=chart.series.map(series=>{
   if(!series||!short(series.name,100)||!Array.isArray(series.values)||!series.values.length||series.values.length>100)throw Error('Invalid chart values.');
   const values=series.values.map(value=>{
    if(chart.type==='scatter'){
     if(!value||!Number.isFinite(value.x)||!Number.isFinite(value.y)||Math.abs(value.x)>1e12||Math.abs(value.y)>1e12)throw Error('Invalid scatter point.');
     return {x:value.x,y:value.y};
    }
    if(!Number.isFinite(value)||Math.abs(value)>1e12||(round&&value<0))throw Error('Invalid chart number.');
    return value;
   });
   if(chart.type!=='scatter'&&values.length!==labels.length)throw Error('Chart labels and values do not match.');
   if(round&&!values.some(value=>value>0))throw Error('A pie chart needs positive values.');
   return {name:series.name,values};
  });
  return {type:chart.type,title:chart.title,subtitle:chart.subtitle||'',xLabel:chart.xLabel||'',yLabel:chart.yLabel||'',unit:chart.unit||'',labels:[...labels],series};
 });
}
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const svgNode=(tag,attrs={},text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attrs))n.setAttribute(key,String(value));if(text!==undefined)n.textContent=text;return n;};
const number=value=>new Intl.NumberFormat(undefined,{maximumFractionDigits:4,notation:Math.abs(value)>=1e6?'compact':'standard'}).format(value);
const clip=(text,length=24)=>text.length>length?text.slice(0,length-1)+'…':text;
function extent(values,zero=false){let lo=Math.min(...values),hi=Math.max(...values);if(zero){lo=Math.min(0,lo);hi=Math.max(0,hi);}if(lo===hi){const pad=Math.abs(lo)*.1||1;lo-=pad;hi+=pad;}return [lo,hi];}

export function renderChart(raw){
 const chart=validateCharts([raw])[0],card=el('section');card.className='tutor-chart';card.setAttribute('aria-label',chart.title);
 const header=el('div');header.className='tutor-chart-header';const heading=el('div');heading.append(el('h3',chart.title));if(chart.subtitle)heading.append(el('p',chart.subtitle));
 const download=el('button','…');download.type='button';download.className='tutor-chart-menu-trigger';download.textContent='';const dots=svgNode('svg',{width:28,height:28,viewBox:'0 0 28 28','aria-hidden':'true',fill:'currentColor'});for(const cx of [5,14,23])dots.append(svgNode('circle',{cx,cy:14,r:2.5}));download.append(dots);download.setAttribute('aria-label',`Image options for ${chart.title}`);download.setAttribute('aria-haspopup','menu');download.setAttribute('aria-expanded','false');header.append(heading,download);card.append(header);
 const menu=el('div');menu.className='tutor-chart-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','menu');card.append(menu);
 const actions=['Copy Image','Download as Image'].map((label,index)=>{
  const button=el('button');button.type='button';button.setAttribute('role','menuitem');
  const icon=svgNode('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'});
  if(index===0){icon.append(svgNode('rect',{x:8,y:3,width:13,height:13,rx:3}),svgNode('rect',{x:3,y:8,width:13,height:13,rx:3}));}
  else icon.append(svgNode('path',{d:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'}));
  button.append(icon,el('span',label));menu.append(button);return button;
 });
 const closeMenu=()=>{if(menu.matches(':popover-open'))menu.hidePopover();};
 download.onclick=()=>{
  if(menu.matches(':popover-open')){closeMenu();return;}
  menu.showPopover();const rect=download.getBoundingClientRect(),box=menu.getBoundingClientRect();
  menu.style.left=`${Math.max(8,Math.min(rect.right-box.width,innerWidth-box.width-8))}px`;
  menu.style.top=`${rect.bottom+6+box.height>innerHeight-8?Math.max(8,rect.top-box.height-6):rect.bottom+6}px`;actions[0].focus();
 };
 menu.addEventListener('toggle',()=>download.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
 menu.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu();download.focus();}
  else if(event.key==='Tab')closeMenu();
  else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const index=actions.indexOf(document.activeElement);actions[event.key==='Home'?0:event.key==='End'?1:(index+1)%2].focus();}
 });
 menu.addEventListener('focusout',event=>{if(event.relatedTarget&&!menu.contains(event.relatedTarget)&&event.relatedTarget!==download)closeMenu();});
 const plot=el('div');plot.className='tutor-chart-plot';card.append(plot);
 const horizontal=chart.type==='horizontalBar',round=['pie','doughnut'].includes(chart.type),W=900,H=horizontal?Math.max(350,chart.labels.length*38+140):470;
 // CSS variables keep existing charts in sync when the theme changes.
 const ink='var(--theme-text, #252b29)',background='var(--chart-background, #ffffff)';
 const svg=svgNode('svg',{xmlns:'http://www.w3.org/2000/svg',viewBox:`0 0 ${W} ${H}`,width:W,height:H,role:'group','aria-label':chart.title,'font-family':'system-ui, sans-serif','font-size':14,fill:ink});
 plot.append(svg);
 const tip=el('div');tip.className='tutor-chart-tooltip';tip.hidden=true;tip.setAttribute('role','status');plot.append(tip);
 const add=(tag,attrs,text)=>{const n=svgNode(tag,attrs,text);svg.append(n);return n;};
 const text=(x,y,value,attrs={})=>add('text',{x,y,...attrs},value);
 function interactive(shape,label){
  shape.setAttribute('tabindex','0');shape.setAttribute('role','img');shape.setAttribute('aria-label',label);shape.classList.add('tutor-chart-mark');
  const show=event=>{tip.textContent=label;tip.hidden=false;const box=plot.getBoundingClientRect(),mark=shape.getBoundingClientRect();const x=event?.clientX??(mark.left+mark.width/2),y=event?.clientY??mark.top;tip.style.left=`${Math.max(4,Math.min(x-box.left+12,box.width-tip.offsetWidth-4))}px`;tip.style.top=`${Math.max(4,Math.min(y-box.top+12,box.height-tip.offsetHeight-4))}px`;};
  shape.addEventListener('pointerenter',show);shape.addEventListener('pointermove',show);shape.addEventListener('focus',()=>show());shape.addEventListener('click',show);
  shape.addEventListener('pointerleave',()=>{tip.hidden=true;});shape.addEventListener('blur',()=>{tip.hidden=true;});shape.addEventListener('keydown',e=>{if(e.key==='Escape')tip.hidden=true;});
 }
 const valueText=value=>`${number(value)}${chart.unit?' '+chart.unit:''}`;
 if(round){
  const values=chart.series[0].values,total=values.reduce((a,b)=>a+b,0),cx=270,cy=220,r=165;let angle=-Math.PI/2;
  values.forEach((value,i)=>{
   if(!value)return;const sweep=value/total*Math.PI*2,end=angle+Math.min(sweep,Math.PI*2-.000001),x1=cx+r*Math.cos(angle),y1=cy+r*Math.sin(angle),x2=cx+r*Math.cos(end),y2=cy+r*Math.sin(end);
   const inner=chart.type==='doughnut'?r*.58:0;
   let d=`M ${x1} ${y1} A ${r} ${r} 0 ${sweep>Math.PI?1:0} 1 ${x2} ${y2}`;
   if(inner)d+=` L ${cx+inner*Math.cos(end)} ${cy+inner*Math.sin(end)} A ${inner} ${inner} 0 ${sweep>Math.PI?1:0} 0 ${cx+inner*Math.cos(angle)} ${cy+inner*Math.sin(angle)} Z`;else d+=` L ${cx} ${cy} Z`;
   interactive(add('path',{d,fill:colors[i%colors.length],stroke:background,'stroke-width':2}),`${chart.labels[i]}: ${valueText(value)} (${number(value/total*100)}%)`);angle+=sweep;
  });
  // Long legends wrap into columns; the accessible data table always contains full labels.
  chart.labels.forEach((label,i)=>{const col=Math.floor(i/12),row=i%12;if(col>1)return;add('rect',{x:485+col*200,y:40+row*30,width:12,height:12,rx:3,fill:colors[i%colors.length]});text(507+col*200,51+row*30,clip(label,20));});
 }else{
  const left=horizontal?160:80,right=40,top=48,bottom=90,pw=W-left-right,ph=H-top-bottom;
  const vals=chart.series.flatMap(s=>s.values.map(v=>chart.type==='scatter'?v.y:v));
  const [lo,hi]=extent(vals,['bar','horizontalBar','area'].includes(chart.type));
  const y=v=>top+ph-(v-lo)/(hi-lo)*ph,xvalue=v=>left+(v-lo)/(hi-lo)*pw;
  const count=chart.labels.length;
  const [xlo,xhi]=chart.type==='scatter'?extent(chart.series.flatMap(s=>s.values.map(v=>v.x))):[0,Math.max(1,count-1)];
  const x=v=>left+(v-xlo)/(xhi-xlo)*pw;
  for(let i=0;i<=5;i++){
   const v=lo+(hi-lo)*i/5;
   if(horizontal){const xx=xvalue(v);add('line',{x1:xx,x2:xx,y1:top,y2:top+ph,stroke:ink,'stroke-opacity':.13});text(xx,top+ph+25,number(v),{'text-anchor':'middle'});}
   else{const yy=y(v);add('line',{x1:left,x2:W-right,y1:yy,y2:yy,stroke:ink,'stroke-opacity':.13});text(left-12,yy+5,number(v),{'text-anchor':'end'});}
  }
  if(chart.type==='scatter')for(let i=0;i<=5;i++)text(left+pw*i/5,top+ph+25,number(xlo+(xhi-xlo)*i/5),{'text-anchor':'middle'});
  else chart.labels.forEach((label,i)=>{
   if(!horizontal&&i%Math.max(1,Math.ceil(count/10)))return;
   text(horizontal?left-12:chart.type==='bar'?left+(i+.5)*pw/count:count===1?left+pw/2:x(i),horizontal?top+(i+.5)*ph/count+5:top+ph+25,clip(label,horizontal?19:12),{'text-anchor':horizontal?'end':'middle'});
  });
  chart.series.forEach((series,si)=>{
   const color=colors[si];
   if(['bar','horizontalBar'].includes(chart.type)){
    series.values.forEach((v,i)=>{
     const group=(horizontal?ph:pw)/count,thickness=group*.74/chart.series.length;
     const pos=(horizontal?top:left)+i*group+group*.13+si*thickness;
     const zero=horizontal?xvalue(0):y(0),end=horizontal?xvalue(v):y(v);
     const attrs=horizontal?{x:Math.min(zero,end),y:pos,width:Math.max(1,Math.abs(end-zero)),height:thickness}:{x:pos,y:Math.min(zero,end),width:thickness,height:Math.max(1,Math.abs(end-zero))};
     interactive(add('rect',{...attrs,rx:3,fill:color}),`${chart.labels[i]} · ${series.name}: ${valueText(v)}`);
    });
   }else{
    const points=series.values.map((v,i)=>chart.type==='scatter'?[x(v.x),y(v.y)]:[count===1?left+pw/2:x(i),y(v)]);
    if(chart.type!=='scatter'){
     const d=points.map(([xx,yy],i)=>`${i?'L':'M'} ${xx} ${yy}`).join(' ');
     if(chart.type==='area')add('path',{d:`${d} L ${points.at(-1)[0]} ${y(0)} L ${points[0][0]} ${y(0)} Z`,fill:color,'fill-opacity':.18});
     add('path',{d,fill:'none',stroke:color,'stroke-width':3,'stroke-linejoin':'round'});
    }
    points.forEach(([xx,yy],i)=>{const v=series.values[i];interactive(add('circle',{cx:xx,cy:yy,r:chart.type==='scatter'?6:5,fill:color,stroke:background,'stroke-width':2}),chart.type==='scatter'?`${series.name}: ${chart.xLabel||'x'} ${number(v.x)}, ${chart.yLabel||'y'} ${valueText(v.y)}`:`${chart.labels[i]} · ${series.name}: ${valueText(v)}`);});
   }
   add('rect',{x:left+si*125,y:12,width:10,height:10,rx:2,fill:color});text(left+16+si*125,22,clip(series.name,14));
  });
  text(left+pw/2,H-20,chart.xLabel,{'text-anchor':'middle'});
  if(chart.yLabel)text(16,top+ph/2,chart.yLabel,{transform:`rotate(-90 16 ${top+ph/2})`,'text-anchor':'middle'});
 }
 const details=el('details'),summary=el('summary','View data'),table=el('table');details.className='tutor-chart-data';details.append(summary,table);card.append(details);
 const tr=el('tr');for(const label of ['Series',chart.type==='scatter'?(chart.xLabel||'x'):'Category',chart.yLabel||'Value'])tr.append(el('th',label));const thead=el('thead');thead.append(tr);table.append(thead);const tbody=el('tbody');table.append(tbody);
 chart.series.forEach(s=>s.values.forEach((v,i)=>{const row=el('tr');for(const cell of [s.name,chart.type==='scatter'?String(v.x):chart.labels[i],chart.type==='scatter'?String(v.y):String(v)])row.append(el('td',cell));tbody.append(row);}));
 table.before(tableActions(table));
 const status=el('p');status.className='tutor-chart-status';status.setAttribute('role','status');status.hidden=true;card.append(status);
 async function imageBlob(){
  let url;
  try{
   const exportSvg=svg.cloneNode(true);
   // Standalone SVG images cannot inherit the page's theme variables.
   const sourceNodes=[svg,...svg.querySelectorAll('*')],exportNodes=[exportSvg,...exportSvg.querySelectorAll('*')];
   sourceNodes.forEach((node,i)=>{const style=getComputedStyle(node);for(const property of ['fill','stroke'])exportNodes[i].setAttribute(property,style[property]);});
   const exportBackground=getComputedStyle(card).getPropertyValue('--chart-background').trim()||'#ffffff';
   exportSvg.setAttribute('height',H+90);exportSvg.setAttribute('viewBox',`0 0 ${W} ${H+90}`);
   const group=svgNode('g',{transform:'translate(0 90)'});while(exportSvg.firstChild)group.append(exportSvg.firstChild);
   exportSvg.append(svgNode('rect',{width:W,height:H+90,fill:exportBackground}),svgNode('text',{x:24,y:35,'font-size':22,'font-weight':600},clip(chart.title,65)),svgNode('text',{x:24,y:63,'font-size':14},clip(chart.subtitle,100)),group);
   url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(exportSvg)],{type:'image/svg+xml'}));
   const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('The chart image could not be created.'));img.src=url;});
   const canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=(H+90)*2;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('The PNG could not be created.');
   return blob;
  }finally{if(url)URL.revokeObjectURL(url);}
 }
 async function exportImage(copy){
  closeMenu();download.disabled=true;status.hidden=true;
  try{
   if(copy){
    if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('Image copying is unavailable in this browser. Use Download as Image.');
    // Start the clipboard write during the click gesture, before rendering finishes.
    await navigator.clipboard.write([new ClipboardItem({'image/png':imageBlob()})]);
    status.textContent='';status.hidden=true;
   }else{
    const blob=await imageBlob(),link=el('a'),png=URL.createObjectURL(blob);link.href=png;link.download=(chart.title.replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,80)||'chart')+'.png';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(png),60000);
   }
  }catch(error){status.textContent=copy?'Could not copy the image. Try Download as Image.':error.message;status.hidden=false;}
  finally{download.disabled=false;download.focus();}
 }
 actions[0].onclick=()=>exportImage(true);actions[1].onclick=()=>exportImage(false);
 return card;
}
