// Shared read-only Gmail DOM adapter for manual refresh and automatic observation.
globalThis.uniHubSchoolMailSnapshot=mailbox=>{
    if(location.origin!=='https://mail.google.com')return {match:false};
    const account=document.querySelector('[aria-label*="Google Account:"]')?.getAttribute('aria-label')||'';
    if(!account.toLowerCase().includes(mailbox.toLowerCase()))return {match:false};
    if(!/^#inbox(?:\/|$)/.test(location.hash))return {match:true,error:'Open your school Inbox in Gmail, then press Refresh here.'};
    const rows=[...document.querySelectorAll('tr[role="row"]')].filter(row=>row.querySelector('[data-legacy-thread-id]'));
    const grid=document.querySelector('table[role="grid"]');
    if(!grid)return {match:true,loading:true};
    const items=rows.map(row=>{
     const identity=row.querySelector('[data-legacy-thread-id]'),sender=row.querySelector('.yW [email]')||row.querySelector('[email]');
     const id=identity?.getAttribute('data-legacy-thread-id')||'',messageId=identity?.getAttribute('data-legacy-last-non-draft-message-id')||identity?.getAttribute('data-legacy-last-message-id')||id;
     const title=row.querySelector('.bog')?.textContent?.trim()||identity?.textContent?.trim()||'(No subject)';
     const snippet=(row.querySelector('.y2')?.textContent||'').replace(/^\s*[-–]\s*/,'').trim();
     return {id,messageId,title:title.slice(0,500),sender:(sender?.getAttribute('name')||sender?.textContent||sender?.getAttribute('email')||'').trim().slice(0,300),snippet:snippet.slice(0,1200),dateLabel:(row.querySelector('.xW [title]')?.getAttribute('title')||'').slice(0,150),url:location.origin+location.pathname+'#inbox/'+id};
    });
    if(items.some(item=>!(/^[a-f0-9]{1,40}$/.test(item.id)&&/^[a-f0-9]{1,40}$/.test(item.messageId))))return {match:true,error:'Gmail returned an unsupported message format. Saved announcements were kept.'};
    return {match:true,mailbox,items,inboxUrl:location.origin+location.pathname+'#inbox'};
};
