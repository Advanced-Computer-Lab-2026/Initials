const path=require('node:path'),fs=require('node:fs');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const mongoose=require('mongoose');
for(const file of fs.readdirSync(path.join(__dirname,'../models')).filter(f=>f.endsWith('.js')))require(path.join(__dirname,'../models',file));
const M=name=>mongoose.model(name),key=value=>String(value?._id||value);
const assert=require('node:assert/strict');
async function main(){
 await mongoose.connect(process.env.MONGODB_URI||process.env.MONGO_URI,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000});
 if(process.argv.includes('--set-current')){
   const saved=require('bson').EJSON.parse(fs.readFileSync(path.join(__dirname,'../.evaluation/prepared.ejson'),'utf8'));
   const target=saved.current._id;
   const flags=await M('Term').find().select('isCurrent').lean();
   fs.writeFileSync(path.join(__dirname,'../.evaluation/current-term-before.json'),JSON.stringify(flags,null,2));
   await M('Term').collection.updateMany({},[{$set:{isCurrent:{$eq:['$_id',target]}}}]);
 }
 const report={checkedAt:new Date().toISOString(),checks:[]};
 const check=async(name,fn)=>{await fn();report.checks.push({name,passed:true});console.log('Passed:',name);};
 const students=await M('Student').find().lean(),term=await M('Term').findOne({isCurrent:true}).lean();
 console.log('Verification term:',term?.season,term?.academicYear,key(term));
 const S=name=>{const student=students.find(s=>s.fullName===name);assert.ok(student,`Missing ${name}`);return student;};
 await check('All 43 students have even semesters and GPA-based standing',async()=>{assert.equal(students.length,43);for(const s of students){assert.equal(s.currentSemester%2,0);assert.equal(s.academicStanding,s.gpa>=3.7?'Probation':'Good Academic Standing');}});
 const {getAdvisingInfo}=require('../services/advisingInfoService');
 const models={Curriculum:M('Curriculum'),Course:M('Course'),CourseResult:M('CourseResult')};
 for(const [name,eligible]of [['Omar Othman',true],['Yara Mahmoud',true],['Ali Othman',false],['Seif Barakat',false],['Habiba Sedky',false]])await check(`${name}: bachelor eligibility ${eligible}`,async()=>assert.equal((await getAdvisingInfo(S(name),models)).bachelorEligibility.eligible,eligible));
 const {validateAdvisingSchedule}=require('../services/advisingScheduleValidation');
 for(const [name,valid,processable]of [['Adam Mourad',false,false],['Jana Shokry',true,true],['Malak Tawfik',true,false],['Mazen Anwar',true,true],['Lina Ragab',true,true],['Salma Tarek',true,true],['Basma Kamel',true,false],['Wael Darwish',true,false],['Dalia Youssef',true,true],['Reem Fathy',true,true]])await check(`${name}: schedule validation and processing gates`,async()=>{const schedule=await M('StudentSchedule').findOne({student:S(name)._id,term:term._id}).lean();assert.ok(schedule);const result=await validateAdvisingSchedule(S(name),term,schedule);assert.equal(result.valid,valid,JSON.stringify(result.issues));assert.equal(result.processable,processable,JSON.stringify(result.issues));});
 const {loadMandatorySelection}=require('../services/mandatorySelectionService');
 const {eligibleOtherCourses}=require('../services/eligibleCourseService');
 await check('Omar has mandatory courses and optional semester-10 courses in Spring',async()=>{const selection=await loadMandatorySelection(S('Omar Othman'),term._id);const codes=selection.mandatory.filter(c=>c.requiredThisTerm).map(c=>c.code);assert.ok(codes.includes('CSEN 602'));assert.ok(codes.includes('MNGT 601'));const other=eligibleOtherCourses(S('Omar Othman'),term,selection);for(const code of ['CSEN 1001','CSEN 1002','HUMA 1001'])assert.ok(other.some(c=>c.code===code),`Missing ${code}`);});
 const swap=require('../services/swapRequests');
 await check('Normal swaps include matching tutorials and exclude tutorial 21',async()=>{const sch=await swap.loadProcessedSchedule(S('Ahmed Mansour')._id,term._id);const description=swap.describeSchedule(sch);assert.ok(description);const groups=await swap.findEligibleGroups({termId:term._id,major:'CS',semester:6,currentGroup:sch.studyGroup,courseCodes:description.courseCodes});assert.ok(groups.some(g=>g.studyGroup==='11'));assert.ok(!groups.some(g=>g.studyGroup==='21'));});
 const {loadPlanningContext,checkPlan}=require('../services/graduationPlanRules');
 for(const name of ['Laila Hassan','Youssef Omar'])await check(`${name}: complete graduation plan satisfies production rules`,async()=>{const plan=await M('GraduationPlan').findOne({student:S(name)._id}).lean();const result=checkPlan(await loadPlanningContext(S(name)),plan.terms.map(t=>({termId:key(t.term),courseIds:t.courses.map(key)})));assert.deepEqual(result.errors,[]);assert.equal(result.complete,true,JSON.stringify(result.missing));});
 await check('Exit-exam case has exactly one failure and no upcoming offering',async()=>{const results=await M('CourseResult').find({student:S('Fares Wahba')._id}).lean();const failed=results.filter(r=>r.outcome==='failed');assert.equal(failed.length,1);const future=await M('Term').find({termEnd:{$gte:new Date()}}).distinct('_id');assert.equal(await M('CourseOffering').countDocuments({course:failed[0].course,term:{$in:future}}),0);});
 await check('Slot occupancy equals actual schedule assignments; full and clash alternatives exist',async()=>{const schedules=await M('StudentSchedule').find().lean(),slots=await M('Slot').find().lean();const counts=new Map();for(const s of schedules)for(const a of s.courses)for(const field of ['lectureSlots','tutorialSlots','labSlots'])for(const id of a[field])counts.set(key(id),(counts.get(key(id))||0)+1);for(const slot of slots)assert.equal(slot.assignedCount,counts.get(key(slot))||0);assert.ok(slots.some(s=>s.capacity===1&&s.assignedCount===1));});
 await check('Wallet payment cases have sufficient and insufficient balances',async()=>{for(const [name,sufficient]of [['Basma Kamel',true],['Wael Darwish',false]]){const wallet=await M('Wallet').findOne({student:S(name)._id}).lean(),charge=await M('ExtraHoursCharge').findOne({student:S(name)._id}).lean();assert.equal(wallet.balance>=charge.amountMinor/100,sufficient);}});
 const app=require('../src/app');const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 try{for(const email of ['hossam.elsayed@guc.edu.eg','mona.abdelrahman@guc.edu.eg','hala.mansour@guc.edu.eg','tamer.fouad@guc.edu.eg','mariam.khaled@guc.edu.eg','dina.sherif@guc.edu.eg','omar.othman@student.guc.edu.eg','ahmed.mansour@student.guc.edu.eg'])await check(`Login: ${email}`,async()=>{const response=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'1234'})});assert.equal(response.status,200);assert.ok((await response.json()).token);});}finally{await new Promise(resolve=>server.close(resolve));}
 fs.writeFileSync(path.join(__dirname,'../.evaluation/verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({passed:report.checks.length},null,2));
}
main().catch(error=>{console.error('Evaluation verification failed:',error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g,'[database]'));process.exitCode=1}).finally(()=>mongoose.disconnect());
