// Database fixtures only. No runtime UI fallback imports this file.
const m = require('mongoose');
const bcrypt = require('bcrypt');
const { requiredSessionsOf, findOverlap } = require('../utils/groupRules');
const { calculateAllowance, calculateBachelorEligibility } = require('../services/advisingEligibility');
const { calculateCost, checkEligibility } = require('../services/extraHoursRules');
const { courseCategory } = require('../services/bachelorProjectService');
const { indexRooms, availableRoomFor } = require('../services/physicalRooms');
const M = name => m.model(name);
const id = () => new m.Types.ObjectId();
const key = value => String(value?._id || value);

async function buildDataset(courses, terms, rooms) {
 const now = new Date();
 const at = days => new Date(now.getTime() - days * 86400000);
 const data = new Map();
 const add = (name, values) => {
   const Model = M(name); const doc = new Model({ _id: id(), createdAt: at(3+(data.get(Model.collection.name)?.length||0)%12), updatedAt: at(1), ...values });
   const error = doc.validateSync(); if (error) throw error;
   const object = doc.toObject({ virtuals: false });
   const rows = data.get(Model.collection.name) || []; rows.push(object); data.set(Model.collection.name, rows);
   return object;
 };
 const inventory = indexRooms(rooms);
 const roomsInUse = new Map();
 const addPhysicalSlot = (term, fields, courseCode) => {
   const occupied = roomsInUse.get(key(term)) ?? [];
   const selectedRoom = availableRoomFor(fields, inventory, occupied);
   if (!selectedRoom) {
     throw Error('No compatible free room for ' + courseCode + ' ' + fields.type + ' group ' + fields.groupNumber
       + ' on ' + fields.day + ' ' + fields.startTime + ' (' + fields.capacity + ' seats). No dataset was applied.');
   }
   const slot = add('Slot', { ...fields, room: selectedRoom.code, roomId: selectedRoom._id });
   occupied.push(slot);
   roomsInUse.set(key(term), occupied);
   return slot;
 };
 const byCode = new Map(courses.map(c => [c.courseCode, c]));
 const C = code => { const course = byCode.get(code); if (!course) throw Error(`Catalogue course missing: ${code}`); return course; };
 const current = terms.find(t => t.isCurrent && t.season === 'Spring') || terms.find(t => t.season === 'Spring' && t.academicYear === '2026-2027');
 if (!current) throw Error('An existing Spring term is required for the even-semester dataset.');
 const previousSpring = terms.filter(t => t.season === 'Spring' && new Date(t.termEnd) < now && key(t) !== key(current)).at(-1);
 const previousWinter = terms.filter(t => t.season === 'Winter' && new Date(t.termEnd) < now).at(-1);
 const currentWinter = terms.find(t => t.season === 'Winter' && t.academicYear === current.academicYear);
 const nextSpring = terms.find(t => t.season === 'Spring' && new Date(t.termStart) > now);
 if (!previousSpring || !previousWinter || !nextSpring) throw Error('Existing previous Winter/Spring and future Spring terms are required.');
 const password = await bcrypt.hash('1234', 10);
 const staff = (fullName, role, inAdvisingSystem = false) => add('User', { fullName, email: `${fullName.toLowerCase().replace(/\s+/g,'.')}@guc.edu.eg`, password, role, isActive: true, inAdvisingSystem });
 const admin = staff('Hossam Elsayed','administrator');
 const coordinator = staff('Mona Abdelrahman','coordinator');
 const advisors = [staff('Hala Mansour','ta',true),staff('Tamer Fouad','ta',true)];
 const lecturer = staff('Mariam Khaled','dr');
 const assistant = staff('Dina Sherif','ta');
 const staffAccounts = [admin,coordinator,...advisors,lecturer,assistant];
 const instructors = courses.map((course,index) => {
   const dr = add('Instructor',{ fullName:index===0?lecturer.fullName:`Dr. ${['Youssef','Mariam','Omar','Salma','Khaled','Dina'][index%6]} ${['Nabil','Hassan','Tarek','Adel','Samir','Farouk'][Math.floor(index/6)%6]}`, email:index===0?lecturer.email:`faculty.${course.courseCode.replace(/\s/g,'').toLowerCase()}@guc.edu.eg`,staffType:'dr',courseNames:[course.name],majors:['CS','DMET'] });
   const ta = add('Instructor',{ fullName:index===0?assistant.fullName:`${['Nour','Hana','Karim','Farida','Amr','Nada'][index%6]} ${['Mansour','Kamal','Ibrahim','Sayed','Fathy','Osman'][Math.floor(index/6)%6]}`,email:index===0?assistant.email:`teaching.${course.courseCode.replace(/\s/g,'').toLowerCase()}@guc.edu.eg`,staffType:'ta',courseNames:[course.name],majors:['CS','DMET'] });
   return { course,dr,ta };
 });
 const legitimate = courses.filter(c => !/^SWPT/.test(c.courseCode) && !/test/i.test(c.name));
 const fits = (course,major) => (course.facultyMajor || []).some(value=>value===major || /university-wide/i.test(value) || (major==='CS'&&/computer science/i.test(value)));
 const curricula = {};
 for (const major of ['CS','DMET']) {
   const pool = legitimate.filter(c=>fits(c,major));
   const ids = new Set(pool.map(key));
   for (let i=0;i<pool.length;i++) for(const prerequisite of pool[i].prerequisites || []) if(!ids.has(key(prerequisite))) { const c=courses.find(c=>key(c)===key(prerequisite));if(!c)throw Error('Missing prerequisite');pool.push(c);ids.add(key(c)); }
   const requirements=pool.filter(c=>c.courseType!=='elective').map(c=>({key:c.courseCode,label:c.name,courseIds:[c._id],requiredCount:1}));
   for(const semester of [9,10]) {const elective=pool.filter(c=>c.courseType==='elective'&&c.recommendedSemester===semester);if(elective.length)requirements.push({key:`elective-${semester}`,label:`Semester ${semester} elective`,courseIds:elective.map(c=>c._id),requiredCount:1});}
   curricula[major]=add('Curriculum',{name:`MET ${major} study plan`,major,requirements});
 }
 const offeringMap=new Map(), slotMap=new Map(), selectionMap=new Map();
 const DAYS=['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday'];
 const timeFor=n=>{const block=((n%36)+36)%36;const hour=8+(block%6)*2;return {day:DAYS[Math.floor(block/6)],startTime:`${String(hour).padStart(2,'0')}:00`,endTime:`${String(hour+2).padStart(2,'0')}:00`};};
 const positions=new Map(), cursors=new Map();
 for(const course of legitimate.sort((a,b)=>a.recommendedSemester-b.recommendedSemester||a.courseCode.localeCompare(b.courseCode))){const pos=cursors.get(course.recommendedSemester)||0;positions.set(key(course),pos);const counts=requiredSessionsOf([],course);const total=Object.values(counts).reduce((a,b)=>a+b,0)||1;cursors.set(course.recommendedSemester,pos+total);}
 const offeringTerms=[previousWinter,previousSpring,current,...(currentWinter?[currentWinter]:[])].filter((t,i,a)=>a.findIndex(x=>key(x)===key(t))===i);
 for(const term of offeringTerms) for(const course of legitimate){
   if(!(course.offeringSeason||[]).includes(term.season))continue;
   // Reserve Machine Learning for an exit-exam case: historical offering only.
   if(course.courseCode==='DEMO CSEN 907' && new Date(term.termEnd)>=now)continue;
   const team=instructors.find(row=>key(row.course)===key(course));
   const majors=['CS','DMET'].filter(major=>fits(course,major));
   if(!majors.length)continue;
   const groups=majors.flatMap(major=>[2,4,6,8,10].filter(s=>s>=Math.min(course.recommendedSemester,10)).map(semester=>({major,semester})));
   const offering=add('CourseOffering',{course:course._id,term:term._id,instructors:[team.dr._id,team.ta._id],eligibleGroups:groups,slots:[],isPublished:true});
   offeringMap.set(`${key(term)}:${course.courseCode}`,offering);
   const counts=requiredSessionsOf([],course);if(!Object.values(counts).some(Boolean))counts.lecture=1;
   for(const tutorial of [1,2,11,12,21]){
     const group=Math.ceil(tutorial/10);let offset=0;const selected=[];
     for(const type of ['lecture','tutorial','lab'])for(let i=0;i<counts[type];i++,offset++){
       const number=type==='lecture'?group:tutorial;
       const existing=type==='lecture'?(selectionMap.get(`${key(offering)}:lecture:${group}`)||[])[i]:null;
       if(existing){selected.push(existing);continue;}
       let position=(positions.get(key(course))+offset+(group-1)*12)%36;
       if(tutorial%10===2&&type!=='lecture'){
         const occupied=new Set();
         for(const other of legitimate.filter(c=>c.recommendedSemester===course.recommendedSemester))for(let i=0;i<requiredSessionsOf([],other).lecture;i++)occupied.add((positions.get(key(other))+i+(group-1)*12)%36);
         const free=Array.from({length:36},(_,i)=>i).filter(i=>!occupied.has(i));
         position=free[(free.indexOf(position)+Math.floor(free.length/2))%free.length];
       }
       const slot=addPhysicalSlot(term,{type,groupNumber:number,...timeFor(position),capacity:40,assignedCount:0,instructor:type==='lecture'?team.dr._id:team.ta._id},course.courseCode);
       slotMap.set(key(slot),slot);offering.slots.push(slot._id);selected.push(slot._id);
       if(type==='lecture'){const list=selectionMap.get(`${key(offering)}:lecture:${group}`)||[];list.push(slot._id);selectionMap.set(`${key(offering)}:lecture:${group}`,list);}
     }
     selectionMap.set(`${key(offering)}:${tutorial}`,selected);
   }
 }
 const offer=(code,term=current)=>{const o=offeringMap.get(`${key(term)}:${code}`);if(!o)throw Error(`No ${term.season} offering for ${code}`);return o;};
 const assignments=(codes,tutorial=1,term=current,slots=true)=>codes.map(code=>{const o=offer(code,term);const ids=slots?selectionMap.get(`${key(o)}:${tutorial}`):[];const typed=type=>ids.filter(id=>slotMap.get(key(id)).type===type);return {courseOffering:o._id,creditHours:C(code).creditHours,lectureSlots:typed('lecture'),tutorialSlots:typed('tutorial'),labSlots:typed('lab')};});
 const templates=new Map();
 for(const [major,semester] of [['CS',4],['CS',6],['DMET',6]])for(const group of [1,2,3]){
   let codes=legitimate.filter(c=>fits(c,major)&&c.recommendedSemester===semester&&(c.offeringSeason||[]).includes(current.season)).map(c=>c.courseCode);
   if(group===3)codes=codes.slice(0,-1);
   const first=(group-1)*10+1;
   const all=assignments(codes,first);
   const lectureSlots=all.flatMap(a=>a.lectureSlots);
   const lectureGroup=add('LectureGroup',{term:current._id,major,semester,groupNumber:group,lectureSlots,daysOff:[]});
   for(const tutorial of group===3?[21]:[first,first+1]){
     const aa=assignments(codes,tutorial);const slots=aa.flatMap(a=>[...a.lectureSlots,...a.tutorialSlots,...a.labSlots]);
     if(findOverlap(slots.map(s=>slotMap.get(key(s)))))throw Error(`Generated template clashes: ${major} ${semester} ${tutorial}`);
     const template=add('ScheduleTemplate',{term:current._id,major,semester,lectureGroup:lectureGroup._id,studyGroup:String(tutorial),slots,isPublished:true});
     templates.set(`${major}:${semester}:${tutorial}`,{template,codes});
   }
 }
 const studentMap=new Map(), cases=[];
 let studentSerial=2001;
 function student(name,semester,scenario,options={}){
   const studentType=options.normal?'Normal':'Advising',major=options.major||'CS';
   const advisor=advisors[studentSerial%2];const gpa=options.gpa??2.3;
   const row=add('Student',{fullName:name,email:`${name.toLowerCase().replace(/\s/g,'.')}@student.guc.edu.eg`,studentId:options.studentId||`66-${studentSerial++}`,role:'student',studentType,major,faculty:'MET',currentSemester:semester,gpa,academicStanding:gpa>=3.7?'Probation':'Good Academic Standing',password,isActive:options.active!==false,curriculum:curricula[major]._id,completedHours:0,...(!options.normal?{advisor:advisor._id,advisingReason:options.reason||(gpa>=3.7?'Probation':'Transfer')}:{bachelorSemester:options.bachelorSemester??8})});
   if(!options.normal)add('AdvisorAssignment',{student:row._id,advisor:advisor._id,assignedAt:at(45)});
   const requiredIds=new Set(curricula[major].requirements.flatMap(r=>r.courseIds.map(key)));
   const failed=new Set(options.failed||[]),missing=new Set(options.missing||[]);
   const limit=options.completeThrough??semester-1;
   const included=legitimate.filter(c=>requiredIds.has(key(c))&&(c.recommendedSemester<=limit||failed.has(c.courseCode))&&!missing.has(c.courseCode));
   const past=terms.filter(t=>['Winter','Spring'].includes(t.season)&&new Date(t.termEnd)<now);
   for(const c of included){const season=c.recommendedSemester%2?'Winter':'Spring';const same=past.filter(t=>t.season===season);const index=Math.min(same.length-1,Math.max(0,Math.floor((c.recommendedSemester-1)/2)));const term=same[index]||previousSpring;const bad=failed.has(c.courseCode);
     add('CourseResult',{student:row._id,course:c._id,term:term._id,attemptNumber:1,examType:'regular',outcome:bad?'failed':'passed',countsTowardCompletion:!bad,finalGrade:bad?5:gpa});
     add('Registration',{student:row._id,course:c._id,term:term._id,status:'completed'});
     if(!bad)row.completedHours+=c.creditHours;
   }
   const entry={student:row,advisor,scenario,options};studentMap.set(name,entry);cases.push(entry);
   return entry;
 }
 const action=(entry,event,days=1,extra={})=>add('WorkflowAction',{student:entry.student._id,term:current._id,action:event,completedAt:at(days),performedBy:{name:entry.advisor.fullName,email:entry.advisor.email,role:'Advisor'},...extra});
 const schedule=(entry,codes,status='Draft',options={})=>{
   const rows=assignments(codes,options.tutorial||1,current,options.slots!==false);
   const hours=rows.reduce((n,a)=>n+a.creditHours,0);
   const bachelor=options.bachelor?{season:'Spring',outcome:'pending'}:undefined;
   const extra=options.bachelor?hours:Math.max(0,hours-calculateAllowance(entry.student).allowedHours);
   const row=add('StudentSchedule',{student:entry.student._id,term:current._id,scheduleType:entry.student.studentType==='Normal'?'Standard':'Advising',status,courses:rows,totalCreditHours:hours,...(bachelor?{bachelorProject:bachelor}:{}),extraHours:{total:extra,approvalStatus:extra?'Pending':'Not Required',paymentStatus:extra?'Awaiting Approval':'Not Required'},...(status==='Ready for Student Review'?{readyAt:at(2)}:{}),...(status==='Processed'?{processedAt:at(2)}:{}),...(options.template?{template:options.template._id,studyGroup:options.template.studyGroup}:{})});
   entry.schedule=row;
   if(entry.student.studentType==='Normal') action(entry,'SCHEDULE_ASSIGNED',3);
   else {action(entry,'DRAFT_SAVED',5);if(status!=='Draft')action(entry,'SENT_FOR_REVIEW',3);if(status==='Processed')action(entry,'PROCESSED',2,{scheduleVersion:1,performedBy:{name:coordinator.fullName,email:coordinator.email,role:'Coordinator'}});}
   if(status==='Processed')for(const code of codes)add('Registration',{student:entry.student._id,course:C(code)._id,term:current._id,status:'current'});
   return row;
 };
 const normalCases=[['Ahmed Mansour',1],['Mariam Farouk',11],['Youssef Nabil',2],['Farida Hassan',21],['Karim Adel',12],['Hana Samir',1]];
 for(const [name,tutorial]of normalCases){const entry=student(name,6,`Normal schedule group ${tutorial}; swaps`,{normal:true});const t=templates.get(`CS:6:${tutorial}`);schedule(entry,t.codes,'Processed',{tutorial,template:t.template});}
 student('Salma Nabil',4,'Normal student awaiting group assignment',{normal:true});
 student('Nour Samir',10,'Normal bachelor: two core and two humanities, semester 10',{normal:true,bachelorSemester:10,completeThrough:9,failed:['DE 404','MNGT 601']});
 student('Laila Adel',8,'Normal student deferring project to semester 10; assign semester-10 coursework',{normal:true,bachelorSemester:10,completeThrough:7});
 student('Hana Tarek',8,'Normal bachelor project in semester 8',{normal:true,completeThrough:7});
 const nour=student('Nour Ibrahim',6,'No schedule, saved preferences and two failed mandatory courses',{failed:['CSEN 602','CSEN 603']});
 const karim=student('Karim Mostafa',4,'No schedule and no preferences',{failed:['CSEN 403']});
 const adam=student('Adam Mourad',6,'Incomplete draft; missing mandatory course and slots',{failed:['CSEN 602','CSEN 603']});schedule(adam,['CSEN 602'],'Draft',{slots:false});
 const jana=student('Jana Shokry',6,'Completed valid Draft: ready to mark for student review',{failed:['CSEN 602','CSEN 603']});schedule(jana,['CSEN 602','CSEN 603']);
 student('Rana Essam',4,'Probation rounding: 34 to 26 hours; no increase',{gpa:3.8,failed:['CSEN 403']});
 student('Hassan Nabil',8,'GPA boundary 3.70: probation, 18 hours; no increase',{gpa:3.7,failed:['CSEN 602'],completeThrough:7});
 const omar=student('Omar Othman',8,'Eligible bachelor: two failed early courses, optional semester-10 core/humanities',{studentId:'66-9002',completeThrough:7,failed:['CSEN 602','MNGT 601']});
 const ali=student('Ali Othman',10,'Bachelor blocked by four failed non-English semester-6 courses',{studentId:'66-9001',completeThrough:7,failed:['CSEN 601','CSEN 602','CSEN 603','CSEN 604']});
 student('Seif Barakat',8,'Bachelor blocked by incomplete RPW',{completeThrough:7,failed:['RPW 401']});
 student('Habiba Sedky',8,'Bachelor blocked by unattended early course',{completeThrough:7,missing:['CSEN 602']});
 student('Yara Mahmoud',8,'Bachelor eligible with no early failures; third core and disallowed humanities checks',{completeThrough:7});
 const malak=student('Malak Tawfik',6,'Ready for review; two pending slot requests',{failed:['CSEN 602','CSEN 603']});schedule(malak,['CSEN 602','CSEN 603'],'Ready for Student Review');
 const maz=student('Mazen Anwar',6,'Processed valid schedule; reopen with reason',{failed:['CSEN 602','CSEN 603']});schedule(maz,['CSEN 602','CSEN 603'],'Processed');
 const lina=student('Lina Ragab',6,'Previously processed and reopened; Draft hidden from student',{failed:['CSEN 602','CSEN 603']});schedule(lina,['CSEN 602','CSEN 603'],'Processed');lina.schedule.status='Draft';delete lina.schedule.processedAt;action(lina,'REOPENED',0.5,{scheduleVersion:1,reason:'Student requested a different tutorial time.',reopeningReason:'Student requested a different tutorial time.'});
 const withdrawal=student('Nada Hesham',6,'Ready schedule and pending request for student withdrawal',{major:'DMET',failed:['DMET 601','DMET 603']});schedule(withdrawal,['DMET 601','DMET 603'],'Ready for Student Review');
 const full=student('Amr Lotfy',6,'Assigned the final seat of an alternative lecture',{failed:['CSEN 602']});schedule(full,['CSEN 602']);
 // A real reservation makes the alternative full; another alternative intentionally clashes.
 const operating=offer('CSEN 602');const original=slotMap.get(key(malak.schedule.courses[0].lectureSlots[0]));
 const fullSlot=addPhysicalSlot(current,{...original,_id:id(),groupNumber:4,day:'Thursday',startTime:'18:00',endTime:'20:00',room:undefined,roomId:undefined,capacity:1,assignedCount:0},'CSEN 602');
 slotMap.set(key(fullSlot),fullSlot);operating.slots.push(fullSlot._id);full.schedule.courses[0].lectureSlots=[fullSlot._id];
 const clashAgainst=slotMap.get(key(malak.schedule.courses[1].labSlots[0]));
 const clashSlot=addPhysicalSlot(current,{...original,_id:id(),groupNumber:5,day:clashAgainst.day,startTime:clashAgainst.startTime,endTime:clashAgainst.endTime,room:undefined,roomId:undefined,capacity:20,assignedCount:0},'CSEN 602');slotMap.set(key(clashSlot),clashSlot);operating.slots.push(clashSlot._id);
 function slotRequest(entry,index,status='Pending',note='Prefer a later group because of commuting.'){
   const assignment=entry.schedule.courses[index];const o=[...offeringMap.values()].find(o=>key(o)===key(assignment.courseOffering));
   const field=assignment.lectureSlots.length?'lectureSlots':assignment.labSlots.length?'labSlots':'tutorialSlots';
   const originalId=assignment[field][0];const replacement=(selectionMap.get(`${key(o)}:11`)||[]).find(s=>slotMap.get(key(s)).type===slotMap.get(key(originalId)).type);
   const request=add('SlotChangeRequest',{student:entry.student._id,term:current._id,schedule:entry.schedule._id,courseOffering:o._id,originalSlot:originalId,currentSlot:originalId,replacementSlot:replacement,componentType:slotMap.get(key(originalId)).type,preferenceNote:note,status,...(status!=='Pending'?{responseNote:status==='Approved'?'Replacement seat confirmed.':'Requested timing could not be accommodated.',decidedAt:at(2),decidedBy:{user:entry.advisor._id,name:entry.advisor.fullName,role:'ta'}}:{})});
   if(status==='Pending')action(entry,'CHANGE_REQUESTED',0.25);
   if(status==='Approved'){assignment[field][0]=replacement;request.approvedSlot=replacement;action(entry,'SLOT_CHANGE_APPROVED',1);}
   return request;
 }
 slotRequest(malak,0);slotRequest(malak,1);slotRequest(withdrawal,0);
 const resolved=student('Salma Tarek',6,'Ready schedule with approved and rejected slot-request history',{failed:['CSEN 602','CSEN 603']});schedule(resolved,['CSEN 602','CSEN 603'],'Ready for Student Review');slotRequest(resolved,0,'Approved');slotRequest(resolved,1,'Rejected');action(resolved,'SLOT_CHANGE_REJECTED',0.1);
 const requestCases=[];
 for(const [name,state,balance]of [['Basma Kamel','AwaitingPaymentChoice',10000],['Wael Darwish','AwaitingPaymentChoice',100],['Maha Ibrahim','Failed',100],['Dalia Youssef','Paid',8000],['Reem Fathy','DeferredToNextInstallment',100],['Tarek Nabil','Pending',3000],['Farah Kamal','Rejected',3000],['Amira Adel','Withdrawn',3000]]){
   const entry=student(name,8,`Extra hours: ${state}; wallet ${balance} EGP`,{completeThrough:7,failed:['MNGT 601']});
   schedule(entry,['MNGT 601'],['Pending','Rejected','Withdrawn'].includes(state)?'Draft':'Ready for Student Review',{bachelor:true});
   entry.walletBalance=balance;
   const priced=calculateCost([{course:C('MNGT 601')._id,creditHours:C('MNGT 601').creditHours,isRepeat:true}]);
   const decision=['Pending','Rejected','Withdrawn'].includes(state)?state:'Approved';const settlementStatus=decision==='Approved'?state:'NotApplicable';
   const check=checkEligibility({semester:8,gpa:entry.student.gpa,graduatingWithinYear:true,currentExtraHours:0},priced.totalHours);
   const history=[{at:at(8),event:'Submitted',decision:'Pending',settlementStatus:'NotApplicable',by:{user:entry.advisor._id,role:'ta'}}];
   if(decision!=='Pending')history.push({at:at(5),event:decision==='Withdrawn'?'Withdrawn':'Decided',decision,settlementStatus:decision==='Approved'?'AwaitingPaymentChoice':'NotApplicable',by:{user:decision==='Withdrawn'?entry.advisor._id:coordinator._id,role:decision==='Withdrawn'?'ta':'coordinator'}});
   const request=add('ExtraHoursRequest',{student:entry.student._id,advisor:entry.advisor._id,term:current._id,...priced,eligibility:{...check,semester:8,gpa:entry.student.gpa,standardAllowance:24,currentExtraHours:0,graduatingWithinYear:true},decision,decisionNote:decision==='Rejected'?'The proposed accompanying course was not approved.':'',...(decision==='Approved'||decision==='Rejected'?{decidedAt:at(5),decidedBy:coordinator._id}:{}),...(decision==='Withdrawn'?{withdrawnAt:at(5)}:{}),settlementStatus,settlementOption:state==='DeferredToNextInstallment'?'Defer':['Paid','Failed'].includes(state)?'PayNow':null,history});
   if(decision==='Approved'){
     const settled=['Paid','DeferredToNextInstallment'].includes(state);
     const approval=add('ExtraHoursApproval',{student:entry.student._id,sourceRequest:request._id,term:current._id,approvedBy:coordinator._id,approvedAt:at(5),status:'approved',hours:priced.totalHours,courses:[C('MNGT 601')._id],amountMinor:priced.totalCost*100,...(settled?{activatedAt:at(2)}:{})});
     const charge=add('ExtraHoursCharge',{student:entry.student._id,approval:approval._id,amountMinor:approval.amountMinor,status:state==='Paid'?'paid':state==='DeferredToNextInstallment'?'deferred':'unpaid',...(settled?{method:state==='Paid'?'wallet':'installment',reference:`${name.toLowerCase().replace(/ /g,'-')}-settled`,settledAt:at(2)}:{})});
     if(state==='Failed')add('PaymentAttempt',{charge:charge._id,status:'failed',createdAt:at(1),updatedAt:at(1)});
     const installment=add('UniversityInstallment',{student:entry.student._id,label:'Next university installment',dueAt:new Date(now.getTime()+30*86400000),status:'outstanding'});
     if(state==='DeferredToNextInstallment')add('DeferredCharge',{charge:charge._id,installment:installment._id,amountMinor:charge.amountMinor,confirmedAt:at(2),status:'outstanding'});
     entry.schedule.extraHours={total:priced.totalHours,approvalStatus:'Approved',paymentStatus:state==='Paid'?'Paid':state==='DeferredToNextInstallment'?'Deferred':'Pending'};
     action(entry,'APPROVED',2.5);if(settled){request.settledAt=at(2);request.history.push({at:at(2),event:'SettlementStatusChanged',decision:'Approved',settlementOption:request.settlementOption,settlementStatus:state,by:{role:'system'}});action(entry,state==='Paid'?'PAYMENT_CHOSEN':'PAYMENT_DEFERRED',1);add('Registration',{student:entry.student._id,course:C('MNGT 601')._id,term:current._id,status:'current',sourceExtraHoursApproval:approval._id});}
   }
   requestCases.push({entry,state,request});
 }
 // A second pending approval enables approving one and rejecting another live.
 const pending=requestCases.find(c=>c.state==='Pending');
 const priced=calculateCost([{course:C('CSEN 1001')._id,creditHours:4,isRepeat:false}]);
 add('ExtraHoursRequest',{student:omar.student._id,advisor:omar.advisor._id,term:current._id,...priced,decision:'Pending',settlementStatus:'NotApplicable',eligibility:{semester:8,gpa:2.3,onProbation:false,standardAllowance:24,currentExtraHours:0,graduatingWithinYear:true,maxTotalAllowed:34,passed:true,reasons:[]},history:[{at:at(3),event:'Submitted',decision:'Pending',settlementStatus:'NotApplicable',by:{user:omar.advisor._id,role:'ta'}}]});
 // Mandatory removal cases preserve genuine failures and valid case reasons.
 for(const [entry,code,status]of [[nour,'CSEN 602','Pending'],[adam,'CSEN 603','Pending'],[ali,'CSEN 604','Rejected'],[jana,'CSEN 603','Approved']]){
   add('MandatoryRemovalRequest',{student:entry.student._id,course:C(code)._id,advisor:entry.advisor._id,caseType:'first-makeup',reason:'The student is entitled to a first makeup and requests removal from this term’s repeat selection.',status,...(status!=='Pending'?{responseNote:status==='Approved'?'Makeup eligibility confirmed.':'Repeat remains necessary for this term.',decidedBy:coordinator._id,decidedAt:at(2)}:{})});
   if(status==='Approved'){entry.schedule.courses=entry.schedule.courses.filter(a=>key(a.courseOffering)!==key(offer(code)));entry.schedule.totalCreditHours=entry.schedule.courses.reduce((n,a)=>n+a.creditHours,0);}
 }
 const exitCases=[];
 for(const [name,status]of [['Fares Wahba','None'],['Yara Gamal','Pending'],['Mostafa Adel','Pending'],['Sama Tamer','Approved'],['Ziad Ashraf','Rejected']]){
   const entry=student(name,10,`Exit-exam eligible: only Machine Learning failed, no upcoming offering; ${status}`,{completeThrough:10,failed:['DEMO CSEN 907']});
   if(status!=='None')add('ExitExamRequest',{student:entry.student._id,course:C('DEMO CSEN 907')._id,advisor:entry.advisor._id,reason:'Only one failed course remains and there is no upcoming regular offering.',status,...(['Approved','Rejected'].includes(status)?{coordinatorResponse:status==='Approved'?'Exit exam approved.':'Please discuss the remaining academic requirement with your advisor.',reviewedBy:coordinator._id}:{})});
   exitCases.push(entry);
 }
 const plans=[];
 for(const [name,status]of [['Nadia Samir','Draft'],['Laila Hassan','Submitted'],['Youssef Omar','Accepted']]){
   const entry=student(name,10,`Graduation plan ${status}; remaining Compiler course`,{completeThrough:10,missing:['CSEN 1003']});
   const plan=add('GraduationPlan',{student:entry.student._id,advisor:entry.advisor._id,status,terms:status==='Draft'?[]:[{term:nextSpring._id,courses:[C('CSEN 1003')._id]}],...(status!=='Draft'?{submittedAt:at(4)}:{}),...(status==='Accepted'?{responseNote:'Remaining course and prerequisites verified.'}:{})});plans.push({entry,plan});
 }
 // Genuine past attempts and makeup eligibility for transcript/history testing.
 const extraAttempt=(entry,code)=>{const row=(data.get(M('CourseResult').collection.name)||[]).find(r=>key(r.student)===key(entry.student)&&key(r.course)===key(C(code)));if(row){const original={...row};row.outcome='failed';row.finalGrade=5;row.countsTowardCompletion=false;add('CourseResult',{...original,_id:id(),attemptNumber:2,examType:'first-makeup',outcome:'passed',finalGrade:2.7,countsTowardCompletion:true});}};
 extraAttempt(nour,'CSEN 202');extraAttempt(adam,'MATH 203');
 for(const [index,entry]of cases.entries()){
   if(entry.student.studentType==='Advising' && !['Karim Mostafa','Adam Mourad'].includes(entry.student.fullName))add('SchedulingPreference',{student:entry.student._id,preferredDays:index%2?['Sunday','Tuesday']:['Monday','Wednesday'],avoidedDays:['Thursday'],preferredTimeRanges:[{from:index%2?'10:00':'08:00',to:'14:00'}],avoidedTimeRanges:[{from:'16:00',to:'18:00'}],daysOff:['Friday'],preferredGroups:['1','11'],note:'Prefer compact teaching days because of commuting.',priorityOrder:index%2?['preferredTimeRanges','daysOff','preferredDays','avoidedDays','preferredGroups','avoidedTimeRanges']:['daysOff','preferredTimeRanges','preferredDays','preferredGroups','avoidedDays','avoidedTimeRanges'],updatedAt:at(index%6)});
   const balance=entry.walletBalance??3000;
   const paid=entry.student.fullName==='Dalia Youssef';
   add('Wallet',{student:entry.student._id,balance,transactions:[{type:'credit',amount:balance+(paid?2000:0),balanceAfter:balance+(paid?2000:0),relatedRef:'University wallet deposit',createdAt:at(12)},...(paid?[{type:'debit',amount:2000,balanceAfter:balance,relatedRef:'Approved extra-hours payment',createdAt:at(2)}]:[])]});
   add('Notification',{recipient:entry.student._id,type:'ACADEMIC_UPDATE',title:'Academic record updated',message:'Your academic record is available in the portal.',link:entry.student.studentType==='Normal'?'/student/schedule':'/academic-records',isRead:index%3===0,createdAt:at(index%9)});
 }
 const swap=(name,status,desiredGroups,days=2)=>{const entry=studentMap.get(name);const t=templates.get(`CS:6:${entry.schedule.studyGroup}`);return add('SwapRequest',{student:entry.student._id,term:status==='Expired'?previousSpring._id:current._id,schedule:entry.schedule._id,major:'CS',semester:6,currentGroup:entry.schedule.studyGroup,courseCodes:[...t.codes].sort(),desiredGroups,status,...(status!=='Open'?{statusChangedAt:at(days)}:{}),createdAt:at(days+2)});};
 swap('Ahmed Mansour','Open',['11','12']);swap('Youssef Nabil','Open',['11']);swap('Karim Adel','Withdrawn',['1']);
 const completedSwap=swap('Hana Samir','Completed',['1']);completedSwap.currentGroup='11';completedSwap.completedBy=studentMap.get('Mariam Farouk').student._id;completedSwap.completedGroup='1';
 swap('Farida Hassan','Expired',['1']);
 for(const name of ['Ahmed Mansour','Youssef Nabil'])action(studentMap.get(name),'SWAP_REQUESTED',1);
 action(studentMap.get('Karim Adel'),'SWAP_WITHDRAWN',1);
 action(studentMap.get('Hana Samir'),'SWAP_COMPLETED',1);
 // Preserve a real previous-term processed schedule for expired-request/history display.
 const expired=studentMap.get('Farida Hassan');const previousCodes=templates.get('CS:6:21').codes;
 const previousAssignments=assignments(previousCodes,21,previousSpring);
 const previousGroup=add('LectureGroup',{term:previousSpring._id,major:'CS',semester:6,groupNumber:3,lectureSlots:previousAssignments.flatMap(a=>a.lectureSlots),daysOff:[]});
 const previousTemplate=add('ScheduleTemplate',{term:previousSpring._id,major:'CS',semester:6,lectureGroup:previousGroup._id,studyGroup:'21',slots:previousAssignments.flatMap(a=>[...a.lectureSlots,...a.tutorialSlots,...a.labSlots]),isPublished:true});
 const previousSchedule=add('StudentSchedule',{student:expired.student._id,term:previousSpring._id,scheduleType:'Standard',status:'Processed',template:previousTemplate._id,studyGroup:'21',courses:previousAssignments,totalCreditHours:previousCodes.reduce((n,c)=>n+C(c).creditHours,0),processedAt:new Date(previousSpring.termEnd)});
 const expiredRequest=(data.get(M('SwapRequest').collection.name)||[]).find(r=>r.status==='Expired');expiredRequest.schedule=previousSchedule._id;
 const mazAction=(data.get(M('WorkflowAction').collection.name)||[]).find(a=>key(a.student)===key(maz.student)&&a.action==='PROCESSED');mazAction.scheduleVersion=2;
 action(maz,'PROCESSED',12,{scheduleVersion:1});action(maz,'REOPENED',9,{scheduleVersion:1,reason:'Lab group availability changed.',reopeningReason:'Lab group availability changed.'});
 const probationStudents=cases.filter(c=>c.student.gpa>=3.7);
 for(const entry of probationStudents)for(const term of [currentWinter||previousWinter,current])add('ProbationRecord',{student:entry.student._id,term:term._id,standing:'Probation'});
 // Real slot counts are derived from all stored assignments, never invented seat counts.
 for(const sch of data.get(M('StudentSchedule').collection.name)||[])for(const a of sch.courses)for(const field of ['lectureSlots','tutorialSlots','labSlots'])for(const sid of a[field]){const slot=slotMap.get(key(sid));if(!slot)throw Error('Unknown assigned slot');slot.assignedCount++;}
 for(const slot of slotMap.values())if(slot.assignedCount>slot.capacity)throw Error('Generated overbooked slot');
 for(const entry of cases)if(entry.student.currentSemester%2)throw Error('Odd-semester fixture');
 for(const name of ['Omar Othman','Yara Mahmoud','Ali Othman','Seif Barakat','Habiba Sedky']){
   const entry=studentMap.get(name);const results=(data.get(M('CourseResult').collection.name)||[]).filter(r=>key(r.student)===key(entry.student));
   const eligibility=calculateBachelorEligibility(curricula[entry.student.major],courses,results);
   if(eligibility.eligible!==['Omar Othman','Yara Mahmoud'].includes(name))throw Error(`Bachelor eligibility mismatch: ${name}: ${eligibility.reason}`);
 }
 // Validate every serialized document after in-memory changes, before deleting anything.
 for(const [collection,rows]of data){const Model=Object.values(m.models).find(Model=>Model.collection.name===collection&&Model.modelName!=='Student');for(const row of rows){const Actual=row.__t==='Student'?M('Student'):Model;const error=new Actual(row).validateSync();if(error)throw error;}}
 return {data,current,previousSpring,previousWinter,nextSpring,cases,staffAccounts,templates,slotMap,offeringMap,courseByCode:byCode,plans,deadline:new Date(now.getTime()+14*86400000)};
}
module.exports={buildDataset};
