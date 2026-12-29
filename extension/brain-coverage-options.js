import {archiveImage} from './tutor-core.js';

// Only a bare schedule link is administrative. A missing file, a syllabus,
// or a schedule with saved teaching text still goes through normal review.
export function scheduleLink(v){
 return !!v.reference&&!v.fileId&&!v.text?.trim()&&!v.extraction&&!v.ocr&&
  /^(?:link to (?:the )?)?(?:course )?(?:schedule|timetable)$/i.test(v.title?.trim());
}
export function archiveChoices(items){
 return items.flatMap(item=>{
  const v=item.versions.at(-1),title=v.fileName||v.title;
  if(!/\.zip$/i.test(title))return [];
  const count=v.extraction?.segments?.filter(archiveImage).length;
  return count===0?[]:[{title,count,id:v.id,sourceKey:item.sourceKey}];
 });
}
export function coverageMessage(gaps){
 return ['Incomplete · '+gaps.length+' items need review',...gaps.map(g=>
  '• '+g.title+(g.page?' p. '+g.page:'')+' — '+g.reason)].join('\n');
}
export function elapsedLabel(ms){
 const seconds=Math.max(0,Math.floor(ms/1000));
 return Math.floor(seconds/60)+'m '+seconds%60+'s';
}
