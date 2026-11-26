const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const mongoose=require('mongoose');
for(const file of fs.readdirSync(path.join(__dirname,'../models')).filter(f=>f.endsWith('.js')))require(path.join(__dirname,'../models',file));
const M=name=>mongoose.model(name),key=v=>String(v?._id||v),folder=path.join(__dirname,'../.evaluation');
async function main(){
 await mongoose.connect(process.env.MONGODB_URI||process.env.MONGO_URI,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000});
 const names=['Student','Course','Term','Curriculum','CourseResult','Registration','CourseOffering','Slot','StudentSchedule','MandatoryRemovalRequest','ExtraHoursApproval','SlotChangeRequest','Wallet','ExtraHoursCharge','GraduationPlan','SwapRequest','ScheduleTemplate'];
 const snapshot={};
 for(let i=0;i<names.length;i+=4)await Promise.all(names.slice(i,i+4).map(async name=>{snapshot[name]=await M(name).find().lean();console.log('Loaded',name);}));
 const rows=name=>snapshot[name],term=rows('Term').find(t=>t.isCurrent),students=rows('Student');
 assert.equal(term.season,'Spring','Spring must be current for even-semester testing');
 const student=name=>{const s=students.find(s=>s.fullName===name);assert.ok(s,name);return s;};
 const courseById=new Map(rows('Course').map(c=>[key(c),c]));
 const curriculum=s=>rows('Curriculum').find(c=>key(c)===key(s.curriculum));
 const results=s=>rows('CourseResult').filter(r=>key(r.student)===key(s));
 const offerings=rows('CourseOffering').filter(o=>key(o.term)===key(term)).map(o=>({...o,course:courseById.get(key(o.course))}));
 const sch=s=>rows('StudentSchedule').find(r=>key(r.student)===key(s)&&key(r.term)===key(term));
 const {calculateBachelorEligibility,calculateAllowance}=require('../services/advisingEligibility');
 const {buildMandatoryCandidates}=require('../services/mandatoryCourseService');
 const {offeringProblem}=require('../services/bachelorProjectService');
 const {collectScheduleIssues}=require('../services/advisingScheduleValidation');
 const {eligibleOtherCourses}=require('../services/eligibleCourseService');
 const report={checkedAt:new Date(),checks:[]};
 const check=(name,fn)=>{fn();report.checks.push({name,passed:true});console.log('Passed:',name);};
 const selection=s=>{
   const rr=results(s),completed=new Set(rr.filter(r=>r.countsTowardCompletion).map(r=>key(r.course)));
   const registrations=rows('Registration').filter(r=>key(r.student)===key(s)&&r.status==='current');
   const removed=new Set(rows('MandatoryRemovalRequest').filter(r=>key(r.student)===key(s)&&r.status==='Approved').map(r=>key(r.course)));
   const mandatory=buildMandatoryCandidates(s,curriculum(s),rows('Course'),rr,registrations).map(c=>{
     const o=offerings.find(o=>key(o.course)===c.id);let problem=o?offeringProblem({...o,course:{...o.course,courseType:'core'}},s,completed):'No published offering in this term.';
     if(!problem&&!o.course.offeringSeason.includes(term.season))problem='Wrong offering season';
     const removalApproved=removed.has(c.id);return {...c,offeringId:o?._id||null,removalApproved,unavailableReason:problem,requiredThisTerm:!removalApproved&&!problem};
   });
   return {mandatory,offerings,completed,allowance:calculateAllowance(s),bachelorEligibility:calculateBachelorEligibility(curriculum(s),rows('Course'),rr),approvals:rows('ExtraHoursApproval').filter(r=>key(r.student)===key(s)&&key(r.term)===key(term)&&r.status==='approved')};
 };
 check('43 students, all even semesters and correct GPA standing',()=>{assert.equal(students.length,43);for(const s of students){assert.equal(s.role,'student');assert.equal(s.currentSemester%2,0);assert.equal(s.academicStanding,s.gpa>=3.7?'Probation':'Good Academic Standing');assert.ok(s.email.endsWith('@student.guc.edu.eg'));assert.equal(s.password,student('Omar Othman').password);}});
 for(const [name,expected]of [['Omar Othman',true],['Yara Mahmoud',true],['Ali Othman',false],['Seif Barakat',false],['Habiba Sedky',false]])check(`${name}: bachelor eligibility`,()=>assert.equal(selection(student(name)).bachelorEligibility.eligible,expected));
 for(const [name,valid,processable]of [['Adam Mourad',false,false],['Jana Shokry',true,true],['Malak Tawfik',true,false],['Mazen Anwar',true,true],['Lina Ragab',true,true],['Salma Tarek',true,true],['Basma Kamel',true,false],['Wael Darwish',true,false],['Dalia Youssef',true,true],['Reem Fathy',true,true]])check(`${name}: schedule rules and processing gates`,()=>{
   const s=student(name),schedule=sch(s);assert.ok(schedule,name);
   const dependencies={pendingSlotRequests:rows('SlotChangeRequest').filter(r=>key(r.student)===key(s)&&key(r.term)===key(term)&&r.status==='Pending').length,pendingApprovals:rows('MandatoryRemovalRequest').filter(r=>key(r.student)===key(s)&&r.status==='Pending').length};
   const result=collectScheduleIssues({student:s,term,schedule,selection:selection(s),slots:rows('Slot'),dependencies});
   assert.equal(result.valid,valid,JSON.stringify(result.issues));assert.equal(result.processable,processable,JSON.stringify(result.issues));
 });
 check('Omar: mandatory retakes plus optional semester-10 core and humanities',()=>{const s=student('Omar Othman'),sel=selection(s);for(const code of ['CSEN 602','MNGT 601'])assert.ok(sel.mandatory.some(c=>c.code===code&&c.requiredThisTerm));const other=eligibleOtherCourses(s,term,sel);for(const code of ['CSEN 1001','CSEN 1002','HUMA 1001'])assert.ok(other.some(c=>c.code===code),code);});
 const swap=require('../services/swapRequests'),{setsMatch}=require('../controllers/swapEligibleGroupsController');
 const populated=schedule=>({...schedule,courses:schedule.courses.map(a=>({...a,courseOffering:{...rows('CourseOffering').find(o=>key(o)===key(a.courseOffering)),course:courseById.get(key(rows('CourseOffering').find(o=>key(o)===key(a.courseOffering)).course))},...Object.fromEntries(['lectureSlots','tutorialSlots','labSlots'].map(f=>[f,a[f].map(id=>rows('Slot').find(slot=>key(slot)===key(id)))]))}))});
 check('Normal swaps: matching and non-matching schedules',()=>{const ahmed=swap.describeSchedule(populated(sch(student('Ahmed Mansour')))),mariam=swap.describeSchedule(populated(sch(student('Mariam Farouk')))),farida=swap.describeSchedule(populated(sch(student('Farida Hassan'))));assert.ok(ahmed&&mariam&&farida);assert.ok(setsMatch(new Set(ahmed.courseCodes),new Set(mariam.courseCodes)));assert.ok(!setsMatch(new Set(ahmed.courseCodes),new Set(farida.courseCodes)));});
 check('Actual assigned counts match schedules; full alternative exists',()=>{const counts=new Map();for(const schedule of rows('StudentSchedule'))for(const a of schedule.courses)for(const f of ['lectureSlots','tutorialSlots','labSlots'])for(const id of a[f])counts.set(key(id),(counts.get(key(id))||0)+1);for(const slot of rows('Slot'))assert.equal(slot.assignedCount,counts.get(key(slot))||0);assert.ok(rows('Slot').some(s=>s.capacity===1&&s.assignedCount===1));});
 check('Wallet sufficient and insufficient cases',()=>{for(const [name,sufficient]of [['Basma Kamel',true],['Wael Darwish',false]]){const s=student(name),wallet=rows('Wallet').find(w=>key(w.student)===key(s)),charge=rows('ExtraHoursCharge').find(c=>key(c.student)===key(s));assert.equal(wallet.balance>=charge.amountMinor/100,sufficient);}});
 const {checkPlan,creditLimitFor}=require('../services/graduationPlanRules');
 for(const name of ['Laila Hassan','Youssef Omar'])check(`${name}: graduation-plan rules`,()=>{const s=student(name),rr=results(s),completed=new Set(rr.filter(r=>r.countsTowardCompletion).map(r=>key(r.course))),current=new Set(rows('Registration').filter(r=>key(r.student)===key(s)&&r.status==='current').map(r=>key(r.course)));
   const requirements=curriculum(s).requirements.map(r=>({...r,courseIds:r.courseIds.map(key),remainingCount:Math.max(0,r.requiredCount-r.courseIds.filter(id=>completed.has(key(id))||current.has(key(id))).length)})).filter(r=>r.remainingCount>0);
   const nextTerms=[],seasons=new Set();for(const t of rows('Term').filter(t=>new Date(t.termStart)>new Date()).sort((a,b)=>new Date(a.termStart)-new Date(b.termStart))){if(!seasons.has(t.season)){seasons.add(t.season);nextTerms.push(t);}}
   const ctx={requirements,remainingIds:new Set(requirements.flatMap(r=>r.courseIds)),courses:courseById,completed,current,nextTerms,creditLimit:creditLimitFor(s),failedRemaining:new Set(),exitExamCourseId:null};
   const plan=rows('GraduationPlan').find(p=>key(p.student)===key(s));const result=checkPlan(ctx,plan.terms.map(t=>({termId:key(t.term),courseIds:t.courses.map(key)})));assert.deepEqual(result.errors,[]);assert.ok(result.complete,JSON.stringify(result.missing));
 });
 check('Exit-exam case: exactly one failure, no upcoming offering',()=>{const failed=results(student('Fares Wahba')).filter(r=>r.outcome==='failed');assert.equal(failed.length,1);const future=new Set(rows('Term').filter(t=>new Date(t.termEnd)>=new Date()).map(key));assert.ok(!rows('CourseOffering').some(o=>key(o.course)===key(failed[0].course)&&future.has(key(o.term))));});
 const app=require('../src/app'),server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 try{const base=`http://127.0.0.1:${server.address().port}`;const emails=['hossam.elsayed@guc.edu.eg','mona.abdelrahman@guc.edu.eg','hala.mansour@guc.edu.eg','tamer.fouad@guc.edu.eg','mariam.khaled@guc.edu.eg','dina.sherif@guc.edu.eg','omar.othman@student.guc.edu.eg','ahmed.mansour@student.guc.edu.eg'];
   for(let i=0;i<emails.length;i+=4)await Promise.all(emails.slice(i,i+4).map(async email=>{const response=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'1234'})});assert.equal(response.status,200,email);assert.ok((await response.json()).token);report.checks.push({name:`Login: ${email}`,passed:true});console.log('Passed login:',email);}));
 }finally{await new Promise(resolve=>server.close(resolve));}
 fs.writeFileSync(path.join(folder,'verification.json'),JSON.stringify(report,null,2));console.log('Verified checks:',report.checks.length);
}
main().catch(error=>{console.error('Evaluation verification failed:',error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g,'[database]'));process.exitCode=1}).finally(()=>mongoose.disconnect());
