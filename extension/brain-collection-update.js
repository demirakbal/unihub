// Existing names are updated only by an explicit user action.
export async function collectCurrentMaterial(item,{existing,updated=false,prepare,allow,save}){
 if(existing&&!updated)return 'unchanged';
 const content=updated?await prepare(item):item.prepared||await prepare(item);
 if(!await allow(content))return null;
 return save(content,{restoreVersion:Boolean(updated),forceVersion:Boolean(updated)});
}
