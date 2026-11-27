const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculateRemovalEligibility } = require('../services/mandatoryRemovalEligibility');

function fixture() {
  const courses = ['CSEN 602','CSEN 603','MATH 401','MATH 203','PHYSp 301','PHYS 202','DE 404'].map((courseCode,i)=>({_id:String(i),courseCode,creditHours:4}));
  return {student:{completedHours:999},courses,candidates:[{id:'0',code:'CSEN 602'}],results:[{course:'0',term:'past',attemptNumber:1,examType:'regular',outcome:'failed',countsTowardCompletion:false}],terms:[{_id:'past',termStart:'2025-01-01'},{_id:'later',termStart:'2026-01-01'}],concurrentCourseIds:[]};
}
const types=f=>calculateRemovalEligibility(f).courses[0]?.cases.map(c=>c.value)||[];

test('every failed regular exam permits a first makeup, even with more than two outstanding failures',()=>{
  const f=fixture();f.results.push(...['1','2','3'].map(course=>({course,outcome:'failed',examType:'regular'})));
  assert.deepEqual(types(f),['first-makeup']);
});
test('second makeup requires a failed first makeup and one or two distinct outstanding failed courses',()=>{
  const f=fixture();f.results.push({course:'0',term:'past',examType:'first-makeup',attemptNumber:2,outcome:'failed'});
  assert.deepEqual(types(f),['second-makeup']);
  f.results.push({course:'1',examType:'regular',outcome:'failed'});assert.deepEqual(types(f),['second-makeup']);
  f.results.push({course:'2',examType:'regular',outcome:'failed'});assert.deepEqual(types(f),[]);
  f.results.push({course:'2',examType:'first-makeup',outcome:'passed',countsTowardCompletion:true});assert.deepEqual(types(f),['second-makeup']);
});
test('a completed course or exhausted second makeup cannot qualify for another makeup',()=>{
  const f=fixture();f.results.push({course:'0',term:'past',attemptNumber:2,examType:'first-makeup',outcome:'passed',countsTowardCompletion:true});assert.deepEqual(types(f),[]);
  f.results[1]={course:'0',term:'past',attemptNumber:3,examType:'second-makeup',outcome:'failed'};assert.deepEqual(types(f),[]);
});
test('a new regular failure in a later term begins a new makeup cycle',()=>{
  const f=fixture();f.results.push({course:'0',term:'past',attemptNumber:3,examType:'second-makeup',outcome:'failed'},{course:'0',term:'later',attemptNumber:1,examType:'regular',outcome:'failed'});assert.deepEqual(types(f),['first-makeup']);
});
test('completed hours come from distinct passed/exempt credits and must be strictly greater than 157',()=>{
  const f=fixture();f.results=[];f.candidates=[{id:'0',code:'CSEN 602'}];
  f.courses.push({_id:'credit',courseCode:'CREDIT',creditHours:157});f.results.push({course:'credit',outcome:'exempt',countsTowardCompletion:true},{course:'credit',outcome:'passed',countsTowardCompletion:true});
  assert.equal(calculateRemovalEligibility(f).completedHours,157);assert.deepEqual(types(f),[]);
  f.courses.at(-1).creditHours=158;assert.deepEqual(types(f),['over-157-hours']);
});
test('all CS, Math and Physics pairs require two same-subject courses in the selected term',()=>{
  for(const [first,second]of [['0','1'],['2','3'],['4','5']]){
    const f=fixture();f.results=[];f.candidates=[{id:first}];f.concurrentCourseIds=[first,second];assert.deepEqual(types(f),['restricted-pair']);
    f.concurrentCourseIds=[first];assert.deepEqual(types(f),[]);
  }
  const f=fixture();f.results=[];f.concurrentCourseIds=['0','2'];assert.deepEqual(types(f),[]);
});
test('approved removals are excluded and eligible cases keep policy priority order',()=>{
  const f=fixture();f.concurrentCourseIds=['0','1'];
  assert.deepEqual(types(f),['first-makeup','restricted-pair']);
  f.candidates[0].removalApproved=true;assert.deepEqual(calculateRemovalEligibility(f).courses,[]);
});

test('request creation revalidates eligibility and rejects a forged or stale removal case',async t=>{
  const Student=require('../models/Student'),Course=require('../models/Course'),Request=require('../models/MandatoryRemovalRequest');
  const service=require('../services/mandatoryRemovalEligibility');
  const controllerPath=require.resolve('../controllers/mandatoryRemovalController');const previous=require.cache[controllerPath];
  const sid='000000000000000000000001',cid='000000000000000000000002';let available=true,created=0;
  t.mock.method(Student,'findById',async()=>({_id:sid,studentType:'Advising',isActive:true}));
  t.mock.method(Course,'findById',async()=>({_id:cid}));
  t.mock.method(Request,'exists',async()=>null);
  t.mock.method(Request,'create',async data=>{created++;return data;});
  t.mock.method(service,'loadRemovalEligibility',async()=>({courses:[{courseId:cid,cases:available?[{value:'first-makeup'}]:[]}]}));
  delete require.cache[controllerPath];const {createRemovalRequest}=require(controllerPath);
  const response=()=>({status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
  const req={body:{studentId:sid,courseId:cid,caseType:'first-makeup',reason:'First makeup is still available.'},user:{_id:sid}};
  try{
    let res=response();await createRemovalRequest(req,res);assert.equal(res.code,201);assert.equal(created,1);
    req.body.caseType='over-157-hours';res=response();await createRemovalRequest(req,res);assert.equal(res.code,400);assert.equal(created,1);
    available=false;req.body.caseType='first-makeup';res=response();await createRemovalRequest(req,res);assert.equal(res.code,400);assert.equal(created,1);
  }finally{if(previous)require.cache[controllerPath]=previous;else delete require.cache[controllerPath];}
});
