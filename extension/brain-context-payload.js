// A single inventory carries both discovery capabilities and Brain annotations.
export function brainContextPayload(directory,organized){
 if(!organized?.coordinator)return {COURSE_DIRECTORY:directory};
 const annotations=new Map(organized.coordinator.materials.map(m=>[m.documentId,m]));
 const materials=directory.map(m=>({...annotations.get(m.documentId),...m}));
 return {ORGANIZED_BRAIN:{...organized,coordinator:{...organized.coordinator,materials}}};
}
