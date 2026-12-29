// Separate additive database: no writes to courses, pins, notes or materials.
let connection;
function database(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const request=indexedDB.open('uniHubTutorChatsV1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('chats',{keyPath:'id'}).createIndex('courseKey','courseKey');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>{connection=null;reject(request.error);};
 });return connection;
}
export async function listChats(courseKey){
 const db=await database();return new Promise((resolve,reject)=>{
  const request=db.transaction('chats').objectStore('chats').index('courseKey').getAll(courseKey);
  request.onsuccess=()=>resolve(request.result.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
  request.onerror=()=>reject(request.error);
 });
}
export async function createChat(courseKey,branch){
 const messages=branch?.chat.courseKey===courseKey?branch.chat.messages.slice(0,branch.end):[];
 const chat={id:crypto.randomUUID(),courseKey,title:branch?'Branch · '+branch.chat.title:'New conversation',updatedAt:new Date().toISOString(),messages};
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite');tx.objectStore('chats').add(chat);
  tx.oncomplete=()=>resolve(chat);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Chat could not be saved.'));
 });
}
export async function deleteChat(courseKey,id){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');
  const request=store.get(id);
  request.onsuccess=()=>{
   const chat=request.result;
   if(!chat||chat.courseKey!==courseKey){tx.abort();return;}
   store.delete(id);
  };
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||Error('Chat could not be deleted.'));
 });
}
export async function appendMessage(courseKey,id,message){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');let chat;
  const request=store.get(id);
  request.onsuccess=()=>{
   chat=request.result;if(!chat||chat.courseKey!==courseKey){tx.abort();return;}
   if(chat.messages.some(m=>m.id===message.id))return;
   chat.messages.push(message);chat.updatedAt=new Date().toISOString();
   if(!chat.customTitle&&!chat.generatedTitle&&message.role==='user'&&chat.messages.filter(m=>m.role==='user').length===1)chat.title=message.text.slice(0,80);
   store.put(chat);
  };
  tx.oncomplete=()=>resolve(chat);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Chat could not be saved.'));
 });
}

export async function setChatBookmark(courseKey,id,messageId,saved){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');let chat;
  const request=store.get(id);
  request.onsuccess=()=>{
   chat=request.result;
   if(!chat||chat.courseKey!==courseKey||!chat.messages.some(message=>message.id===messageId&&message.role==='user')){tx.abort();return;}
   const valid=new Set(chat.messages.filter(message=>message.role==='user').map(message=>message.id));
   const bookmarks=new Set((chat.bookmarks||[]).filter(value=>valid.has(value)));
   if(saved)bookmarks.add(messageId);else bookmarks.delete(messageId);
   chat.bookmarks=[...bookmarks];store.put(chat);
  };
  tx.oncomplete=()=>resolve(chat);tx.onabort=tx.onerror=()=>reject(tx.error||Error('The saved chat position could not be updated.'));
 });
}

export async function replacePausedMessage(courseKey,id,userId,message){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');let chat;
  const request=store.get(id);
  request.onsuccess=()=>{
   chat=request.result;
   if(!chat||chat.courseKey!==courseKey){tx.abort();return;}
   const paused=chat.messages.at(-1),user=chat.messages.at(-2);
   if(!paused||!(paused.kind==='paused'||paused.text==='Answer cancelled. Your saved conversation is kept.')||user?.role!=='user'||user.id!==userId){tx.abort();return;}
   chat.messages.splice(-2,2,{...message,id:userId});
   chat.updatedAt=new Date().toISOString();
   if(!chat.customTitle&&!chat.generatedTitle&&chat.messages.filter(m=>m.role==='user').length===1)chat.title=message.text.slice(0,80);
   store.put(chat);
  };
  tx.oncomplete=()=>resolve(chat);
  tx.onabort=tx.onerror=()=>reject(tx.error||Error('The paused message could not be replaced. Reopen this conversation and try again.'));
 });
}

export async function replaceLastUserMessage(courseKey,id,userId,message){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');let chat;
  const request=store.get(id);
  request.onsuccess=()=>{
   chat=request.result;if(!chat||chat.courseKey!==courseKey){tx.abort();return;}
   const index=chat.messages.findLastIndex(item=>item.role==='user'&&!item.steering);
   if(index<0||chat.messages[index].id!==userId){tx.abort();return;}
   chat.messages.splice(index,chat.messages.length-index,{...message,id:userId});
   chat.updatedAt=new Date().toISOString();
   if(!chat.customTitle&&!chat.generatedTitle&&chat.messages.filter(item=>item.role==='user').length===1)chat.title=message.text.slice(0,80);
   store.put(chat);
  };
  tx.oncomplete=()=>resolve(chat);
  tx.onabort=tx.onerror=()=>reject(tx.error||Error('The latest message could not be replaced. Reopen the conversation and try again.'));
 });
}

export async function renameChat(courseKey,id,title){
 const name=title.trim();if(!name||name.length>80)throw Error('Use a chat name of 1–80 characters.');
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');let chat;
  const request=store.get(id);
  request.onsuccess=()=>{
   chat=request.result;if(!chat||chat.courseKey!==courseKey){tx.abort();return;}
   chat.title=name;chat.customTitle=true;store.put(chat);
  };
  tx.oncomplete=()=>resolve(chat);
  tx.onabort=tx.onerror=()=>reject(tx.error||Error('Chat could not be renamed.'));
 });
}

export async function applyGeneratedChatTitle(courseKey,id,title){
 const name=typeof title==='string'?title.replace(/\s+/g,' ').trim():'';
 if(!name||name.length>80)throw Error('ChatGPT returned an invalid chat title.');
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');let chat;
  const request=store.get(id);request.onsuccess=()=>{
   chat=request.result;if(!chat||chat.courseKey!==courseKey){tx.abort();return;}
   // Read the latest record so a manual rename always wins this race.
   if(!chat.customTitle&&!chat.generatedTitle){chat.title=name;chat.generatedTitle=true;store.put(chat);}
  };
  tx.oncomplete=()=>resolve(chat);tx.onabort=tx.onerror=()=>reject(tx.error||Error('The generated title could not be saved.'));
 });
}
