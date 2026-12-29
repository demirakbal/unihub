// Only fixed folder names can reach Desktop paths. Ignore document contents.
export function materialCategory(v){
 const name=[v.title,v.fileName,v.path].join(' ').replace(/[_-]+/g,' ');
 if(/assignment|homework|exercise|exam(?!pl)|quiz|practice|tutorial|answer key|\bsolutions?\b/i.test(name))return 'Assignments & practice';
 if(/syllabus|overview|grading|schedule|course guide/i.test(name))return 'Course information';
 if(/lecture|slides|presentation|week\s*\d/i.test(name))return 'Lectures & slides';
 if(/reading|chapter|book|paper|article/i.test(name))return 'Readings';
 return 'Other course materials';
}
