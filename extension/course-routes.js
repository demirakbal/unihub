let knownCourses=[];
function slug(course){
 const name=(course.name||'').split(',')[0].replace(/\[[^\]]*\]/g,'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 return name||'course-'+course.courseKey;
}
export function courseHref(value,courses=knownCourses){
 const course=typeof value==='object'?value:courses.find(course=>String(course.courseKey)===String(value));
 if(!course)return '#course/'+value;
 const name=slug(course),duplicates=courses.filter(candidate=>slug(candidate)===name).length>1;
 return '#'+name+(duplicates?'-'+course.courseKey:'');
}
export function courseKeyFromHash(hash=location.hash){
 const numeric=hash.match(/^#course\/([1-9][0-9]{0,17})$/);if(numeric)return numeric[1];
 return knownCourses.find(course=>courseHref(course)===hash)?.courseKey;
}
export function registerCourseRoutes(courses){knownCourses=courses;window.dispatchEvent(new Event('uni-hub-routes-ready'));}
