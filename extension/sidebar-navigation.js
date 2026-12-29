import {courseHref} from './course-routes.js';
export function renderPinnedNavigation(courses,{dashboard=false}={}){
 const target=document.getElementById('pinned-course-links');if(!target)return;target.replaceChildren();
 for(const course of courses.filter(c=>c.pinned).sort((a,b)=>a.name.localeCompare(b.name))){
  const link=document.createElement('a');link.href=(dashboard?'':'hub.html')+courseHref(course,courses);link.textContent=course.name;
  if(dashboard&&location.hash===link.getAttribute('href'))link.setAttribute('aria-current','page');target.append(link);
 }
}
