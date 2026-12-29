import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export function compareQualityRuns(baseline,candidate){
 for(const key of ['datasetHash','model','effort','scope'])if(typeof baseline[key]!=='string'||!baseline[key]||baseline[key]!==candidate[key])throw Error('Comparison requires the same '+key+'.');
 for(const run of [baseline,candidate]){
  if(!Number.isSafeInteger(run.totalTokens)||run.totalTokens<0||!Array.isArray(run.cases)||!run.cases.length||new Set(run.cases.map(c=>c.id)).size!==run.cases.length)throw Error('Invalid measured usage or case inventory.');
  for(const c of run.cases)if(typeof c.id!=='string'||!c.id||c.reviewed!==true||['correct','citationsCorrect','complete'].some(k=>typeof c[k]!=='boolean')||!Number.isSafeInteger(c.unsupportedClaims)||c.unsupportedClaims<0)throw Error('Every case needs an original-grounded review, including citations and omissions.');
 }
 if(baseline.cases.length!==candidate.cases.length||baseline.cases.some(c=>!candidate.cases.some(x=>x.id===c.id)))throw Error('Different evaluation tasks.');
 const regressions=[];
 for(const a of baseline.cases){const b=candidate.cases.find(c=>c.id===a.id),worse=['correct','citationsCorrect','complete'].filter(k=>a[k]&&!b[k]);if(b.unsupportedClaims>a.unsupportedClaims)worse.push('unsupportedClaims');if(worse.length)regressions.push({id:a.id,worse});}
 const unresolved=candidate.cases.filter(c=>!c.correct||!c.citationsCorrect||!c.complete||c.unsupportedClaims).map(c=>c.id);
 const tokenReduction=baseline.totalTokens-candidate.totalTokens;
 return {acceptable:!regressions.length&&!unresolved.length&&tokenReduction>0,regressions,unresolved,tokenReduction,tokenReductionPercent:baseline.totalTokens?100*tokenReduction/baseline.totalTokens:null,notice:'Results apply only to these reviewed tested cases, model settings and usage scope; they do not establish a globally optimal Brain.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv.length!==4)throw Error('Usage: node scripts/compare-brain-quality.mjs baseline.json candidate.json');const [a,b]=await Promise.all(process.argv.slice(2).map(p=>fs.readFile(p,'utf8').then(JSON.parse)));console.log(JSON.stringify(compareQualityRuns(a,b),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
