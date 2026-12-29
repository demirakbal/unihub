import test from 'node:test';
import assert from 'node:assert/strict';
import {brainActivities,activityStage,buildPhase} from '../extension/brain-progress.js';
test('three overlapping documents retain independent stages and start times',async()=>{
 let current,time=100;const tracker=brainActivities(value=>current=value,()=>time++),finish=[],handles=[];
 const jobs=['one','two','three'].map(id=>tracker.run(id,id,activity=>{
  handles.push(activity);return new Promise(resolve=>finish.push(resolve));
 }));
 assert.deepEqual(current.map(x=>x.startedAt),[100,101,102]);
 handles[1].update('Reviewing original evidence: Page 1 through Page 4');
 assert.equal(current[0].stage,'Analyzing documents');
 assert.equal(current[1].stage,'Reviewing original evidence: Page 1 through Page 4');
 const snapshot=current;handles[2].update('Saving document');
 assert.equal(snapshot[2].stage,'Analyzing documents');
 finish[1]();await jobs[1];assert.deepEqual(current.map(x=>x.id),['one','three']);
 finish[0]();finish[2]();await Promise.all(jobs);assert.deepEqual(current,[]);
});
test('failed or paused work removes its live row',async()=>{
 let current;const tracker=brainActivities(value=>current=value);
 await assert.rejects(tracker.run('a','Exam',async()=>{throw new Error('Paused');}),/Paused/);
 assert.deepEqual(current,[]);
});
test('visible stages are concise and exclude request diagnostics',()=>{
 assert.equal(activityStage('Reviewing original evidence: Page 1 through Page 4 (0 pages already reviewed)'), 'Reviewing original pages');
 assert.equal(activityStage('Analysis: generating-response · 4090 response characters'),'Analyzing document');
 assert.equal(buildPhase('assessment'),'Analyzing exams and requirements');
});
