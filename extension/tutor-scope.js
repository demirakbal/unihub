export const modes={auto:'Automatic',course:'Course only',selected:'Selected materials',web:'Web enabled'};
export function sourceScope(mode,ids=[]){
 if(!Object.hasOwn(modes,mode))throw Error('Choose a source mode.');
 const strict=mode==='course'||mode==='selected';
 const selected=mode==='selected'?[...new Set(ids)].sort():[];
 if(mode==='selected'&&!selected.length)throw Error('Choose at least one saved material.');
 return {mode,strict,selected,web:mode==='web',key:JSON.stringify([mode,selected])};
}
export function scopedItems(items,scope){
 if(scope.mode!=='selected')return items;
 const allowed=items.filter(i=>scope.selected.includes(i.versions.at(-1)?.id));
 if(allowed.length!==scope.selected.length)throw Error('Your selected materials changed. Choose the current versions.');
 return allowed;
}
export function scopeAnswer(answer,evidence,scope){
 if(!scope.strict||answer.insufficient)return answer;
 if(!answer.paragraphs.length||answer.paragraphs.some(p=>!p.sources.length||p.sources.some(id=>!evidence.some(e=>e.id===id))))throw Error('The reply lacked a saved citation. No answer was accepted.');
 return answer;
}
export function mountScope(courseItems,getCourse){
 const mode=document.getElementById('tutor-scope'),choose=document.getElementById('tutor-pick');
 let ids=[];
 for(const [id,title] of Object.entries(modes))mode.add(new Option(title,id));
 const paint=()=>{choose.hidden=mode.value!=='selected';choose.textContent=ids.length?ids.length+' selected':'Choose files';};
 choose.onclick=async()=>{
  const course=getCourse(),dialog=document.createElement('dialog'),form=document.createElement('form');
  dialog.className='brain-reader';dialog.setAttribute('aria-label','Choose saved materials');form.method='dialog';
  const heading=document.createElement('h3');heading.textContent='Choose saved materials';form.append(heading);
  const items=await courseItems(course).catch(e=>{document.getElementById('tutor-status').textContent=e.message;});
  if(!items||course!==getCourse())return;
  if(!items.length)form.append('No saved materials. Add to Brain first.');
  for(const item of items){
   const v=item.versions.at(-1),label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.name='version';input.value=v.id;input.checked=ids.includes(v.id);
   label.append(input,document.createTextNode(v.title||v.fileName));form.append(label);
  }
  for(const name of ['Cancel','Use selection']){
   const b=document.createElement('button');b.value=b.textContent=name;form.append(b);
  }
  dialog.onclose=()=>{if(dialog.returnValue==='Use selection'&&course===getCourse()){ids=new FormData(form).getAll('version');paint();}dialog.remove();};
  dialog.append(form);document.body.append(dialog);dialog.showModal();
 };
 mode.onchange=()=>{paint();if(!choose.hidden)choose.click();};
 paint();
 return {use(versions){ids=[...new Set(versions)];mode.value='selected';paint();},reset(){ids=[];mode.value='auto';paint();},get:()=>sourceScope(mode.value,ids)};
}
