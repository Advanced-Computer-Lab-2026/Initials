const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { EJSON } = require('bson');
for (const name of fs.readdirSync(path.join(__dirname, '../models')).filter(name => name.endsWith('.js'))) require(path.join(__dirname, '../models', name));
const model = name => mongoose.model(name);
const local = path.join(__dirname, '../.evaluation');

async function main() {
 const offline=process.argv.includes('--offline');
 if(!offline)await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000 });
 fs.mkdirSync(local, { recursive: true });
 const cached=offline?EJSON.parse(fs.readFileSync(path.join(local,'catalogue.json'),'utf8')):null;
 const courses = cached?.courses || await model('Course').find().lean();
 const terms = cached?.terms || await model('Term').find().sort({ termStart: 1 }).lean();
 const rooms = offline ? cached?.rooms : await model('Room').find().lean();
 if (!rooms?.length) throw Error('A physical room inventory is required. Refresh the online catalogue before using offline mode.');
 fs.writeFileSync(path.join(local,'catalogue.json'),EJSON.stringify({courses,terms,rooms}));
 const {buildDataset}=require('./sprintEvaluationDataset.cjs');
 const plan=await buildDataset(courses,terms,rooms);
 const counts=Object.fromEntries([...plan.data].map(([name,rows])=>[name,rows.length]));
 console.log(JSON.stringify({mode:process.argv.includes('--apply')?'apply':'plan',currentTerm:`${plan.current.season} ${plan.current.academicYear}`,counts,students:plan.cases.length},null,2));
 const writeGuide=backup=>{
   const accountLines=plan.staffAccounts.map(a=>`| ${a.fullName} | ${a.role}${a.inAdvisingSystem?' / Advisor':''} | ${a.email} |`);
   const studentLines=plan.cases.map(({student:s,advisor,scenario})=>`| ${s.studentId} | ${s.fullName} | ${s.studentType} | ${s.currentSemester} | ${s.gpa} | ${s.email} | ${s.studentType==='Advising'?advisor.fullName:'—'} | ${scenario} |`);
   const content=`# Sprint 2 evaluation dataset\n\nAll accounts use password **1234**. These are fictional evaluation accounts stored in MongoDB, with no application fallback data.\n\nTerm: **${plan.current.season} ${plan.current.academicYear}**. Advising/swap deadlines extended to ${plan.deadline.toISOString()}. Original courses and all term fields except these approved deadlines are retained.\n\nBackup: ${backup||'Not applied yet'}\n\n## Staff logins\n\n| Name | Role | Email |\n|---|---|---|\n${accountLines.join('\n')}\n\n## Student cases\n\n| ID | Name | Type | Semester | GPA | Login email | Advisor | Case |\n|---|---|---|---|---|---|---|---|\n${studentLines.join('\n')}\n\n## Live tests\n\n- Req 58: Nour has submitted preferences; Karim and Adam have none. Save as the student, reopen the staff page, check priority and Updated time.\n- Req 59: Rana (semester 4, GPA 3.8) has 26 hours; Hassan (semester 8, exactly 3.70) has 18 hours; neither can increase.\n- Req 60: Omar is eligible with CSEN 602 and MNGT 601 failed; select these mandatory courses, then CSEN 1001 and HUMA 1001 for exactly two core and two humanities. Try a third core CSEN 1002 and ensure it is blocked. All accompanying hours require approval and payment/deferment. Omar begins with no bachelor project.\n- Bachelor negatives: Ali has four non-English failures; Seif lacks RPW; Habiba has an unattended early course. Yara is fully eligible.\n- Reqs 61–75: Nour starts without a schedule, Adam has a partial draft, Jana has a completed valid draft. Save mandatory selection before adding optional courses; inspect multiple lecture/tutorial/lab choices.\n- Mandatory removals: pending requests for Nour and Adam; approved for Jana, rejected for Ali. Use different Advisors and dates to filter/search.\n- Reqs 76–82 / 48: Malak is Ready with two Pending slot-change requests; Nada has a withdrawable request. Malak's CSEN 602 alternative lecture group 4 is full (Amr holds its seat); group 5 clashes with the selected CSEN 603 lab. Group 2 is a safe replacement. Mazen is Processed and can be reopened with a reason; Lina is already reopened.\n- Swaps: Ahmed (tutorial 1), Mariam (11) and Youssef (2) have matching course sets. Ahmed and Youssef have Open requests. Farida (21) has a different course set. Karim has Withdrawn history; Hana has Completed history; Farida has a previous-term Expired request.\n- Payments: Basma has 10000 EGP; Wael has 100 EGP against a 2000 EGP unpaid charge. Maha has a failed attempt and can retry; Dalia has a paid wallet charge; Reem has a deferred charge and next installment. Tarek and Omar have Pending extra-hour requests; Farah is Rejected; Amira is Withdrawn.\n- Graduation: Nadia has Draft, Laila Hassan Submitted, Youssef Omar Accepted. Their remaining Compiler course is planned in the next saved Spring term.\n- Exit exams: Fares is eligible to submit; Yara Gamal and Mostafa have Pending requests; Sama is Approved; Ziad is Rejected. Machine Learning is the sole failed course and has no upcoming offering.\n- Normal bachelor exchange: Laila Adel (semester 8, project chosen for 10) uses semester-10 coursework. Nour Samir (semester 10) can select two core plus two permitted humanities with his project. Hana Tarek is a semester-8 project case.\n- Reports: search by the names/IDs above; compare both Advisors; filter status and date; export financial and schedule histories.\n\n## Integrations\n\nCredentials in server/.env are retained. Seeded historical payment states do not make external Stripe transactions. New Google connections require signing in and clicking Connect Google Calendar. Calendar tokens are never fabricated. No emails are sent by this reset. See integration-status.json for configuration checks.\n`;
   fs.writeFileSync(path.join(local,'TEST_GUIDE.md'),content);
   fs.writeFileSync(path.join(local,'credentials.json'),JSON.stringify({password:'1234',staff:plan.staffAccounts.map(a=>({name:a.fullName,email:a.email,role:a.role,advisor:a.inAdvisingSystem})),students:plan.cases.map(c=>({name:c.student.fullName,email:c.student.email,id:c.student.studentId,scenario:c.scenario}))},null,2));
 };
 writeGuide();
 if(!process.argv.includes('--apply'))return;
 if(offline)throw Error('Offline mode cannot apply changes.');
 if(!process.argv.includes('--confirm-reset'))throw Error('Explicit --confirm-reset is required to replace database records.');
 if(process.argv.includes('--resumable')){
   await resumableReset(plan,writeGuide);
   return;
 }
 const db=mongoose.connection.db;
 const collections=(await db.listCollections().toArray()).filter(c=>c.type==='collection');
 const snapshot={database:db.databaseName,at:new Date(),collections:{}};
 for(const collection of collections)snapshot.collections[collection.name]=await db.collection(collection.name).find().toArray();
 const serialized=EJSON.stringify(snapshot);const compressed=zlib.gzipSync(serialized);
 const backup=path.join(local,`database-backup-${Date.now()}.ejson.gz`);
 fs.writeFileSync(backup,compressed,{flag:'wx'});
 if(zlib.gunzipSync(fs.readFileSync(backup)).toString()!==serialized)throw Error('Backup verification failed. No records deleted.');
 const fingerprint=rows=>crypto.createHash('sha256').update(EJSON.stringify([...rows].sort((a,b)=>String(a._id).localeCompare(String(b._id))))).digest('hex');
 const courseHash=fingerprint(snapshot.collections[MONGOOSE_COLLECTION('Course')]);
 const session=await mongoose.startSession();
 try{await session.withTransaction(async()=>{
   console.log('Replacing records inside transaction...');
   for(const collection of collections)if(![MONGOOSE_COLLECTION('Course'),MONGOOSE_COLLECTION('Term'),MONGOOSE_COLLECTION('Room')].includes(collection.name)&&snapshot.collections[collection.name].length)await db.collection(collection.name).deleteMany({}, {session});
   for(const [collection,rows]of plan.data)if(rows.length)await db.collection(collection).insertMany(rows,{session,ordered:true});
   await model('Term').updateOne({_id:plan.current._id},{$set:{advisingDeadline:plan.deadline,scheduleSwapDeadline:plan.deadline}},{session,timestamps:false});
   if(await model('Student').countDocuments({currentSemester:{$mod:[2,1]}}).session(session))throw Error('Odd-semester students found.');
   if(fingerprint(await db.collection(MONGOOSE_COLLECTION('Course')).find({}, {session}).toArray())!==courseHash)throw Error('Course catalogue changed.');
   const remainingTerms=await db.collection(MONGOOSE_COLLECTION('Term')).find({}, {session}).toArray();
   const originalTerms=snapshot.collections[MONGOOSE_COLLECTION('Term')];
   const normalize=rows=>rows.map(row=>{const copy={...row};if(String(row._id)===String(plan.current._id)){delete copy.advisingDeadline;delete copy.scheduleSwapDeadline;}return copy;});
   if(fingerprint(normalize(remainingTerms))!==fingerprint(normalize(originalTerms)))throw Error('Unexpected term changes.');
 },{maxCommitTimeMS:30000});}finally{await session.endSession();}
 writeGuide(backup);
 console.log(JSON.stringify({reset:'committed',backup,guide:path.join(local,'TEST_GUIDE.md'),counts},null,2));
 const {validateAdvisingSchedule}=require('../services/advisingScheduleValidation');
 for(const name of ['Jana Shokry','Malak Tawfik','Mazen Anwar','Lina Ragab','Salma Tarek','Dalia Youssef','Reem Fathy']){
   const entry=plan.cases.find(c=>c.student.fullName===name);
   const result=await validateAdvisingSchedule(entry.student,plan.current,entry.schedule);
   console.log(JSON.stringify({student:name,valid:result.valid,processable:result.processable,issues:result.issues.map(i=>i.message)}));
   if(!result.valid)throw Error(`${name}: seeded schedule validation failed.`);
   if(['Jana Shokry','Mazen Anwar','Dalia Youssef','Reem Fathy'].includes(name)&&!result.processable)throw Error(`${name}: unexpected processing blocker.`);
 }
}
function MONGOOSE_COLLECTION(name){return model(name).collection.name;}

async function resumableReset(plan,writeGuide){
 const db=mongoose.connection.db,statePath=path.join(local,'reset-state.json'),preparedPath=path.join(local,'prepared.ejson');
 const retry=async work=>{let last;for(let attempt=0;attempt<5;attempt++){try{return await work();}catch(error){last=error;if(!/MongoNetwork|MongoServerSelection|MongoNotConnected|MongoWriteConcern/.test(error.name))throw error;console.log(`Connection retry ${attempt+1}/5`);await new Promise(resolve=>setTimeout(resolve,1000));}}throw last;};
 const parallel=async(items,work)=>{for(let i=0;i<items.length;i+=4){const results=await Promise.allSettled(items.slice(i,i+4).map(work));const failure=results.find(r=>r.status==='rejected');if(failure)throw failure.reason;}};
 let state;
 if(fs.existsSync(statePath)){
   state=JSON.parse(fs.readFileSync(statePath,'utf8'));
   if(state.database!==db.databaseName)throw Error('Checkpoint database mismatch');
   const saved=EJSON.parse(fs.readFileSync(preparedPath,'utf8'));
   Object.assign(plan,saved);plan.data=new Map(saved.data);
   console.log('Resuming saved evaluation dataset.');
 }else{
   const collections=(await retry(()=>db.listCollections().toArray())).filter(c=>c.type==='collection');
   const snapshot={database:db.databaseName,at:new Date(),collections:{}};
   await parallel(collections,async c=>{snapshot.collections[c.name]=await retry(()=>db.collection(c.name).find().toArray());console.log(`Backed up ${c.name}`);});
   const serialized=EJSON.stringify(snapshot);const backup=path.join(local,`database-backup-${Date.now()}.ejson.gz`);
   fs.writeFileSync(backup,zlib.gzipSync(serialized),{flag:'wx'});
   if(zlib.gunzipSync(fs.readFileSync(backup)).toString()!==serialized)throw Error('Backup verification failed');
   state={database:db.databaseName,backup,collections:collections.map(c=>c.name),cleared:[],inserted:[],committed:false};
   fs.writeFileSync(preparedPath,EJSON.stringify({...plan,data:[...plan.data],templates:undefined,slotMap:undefined,offeringMap:undefined,courseByCode:undefined}));
   fs.writeFileSync(statePath,JSON.stringify(state,null,2));
 }
 const persist=()=>fs.writeFileSync(statePath,JSON.stringify(state,null,2));
 const preserved=[MONGOOSE_COLLECTION('Course'),MONGOOSE_COLLECTION('Term'),MONGOOSE_COLLECTION('Room')];
 if(!state.committed){
   await parallel(state.collections.filter(name=>!preserved.includes(name)&&!state.cleared.includes(name)),async name=>{await retry(()=>db.collection(name).deleteMany({}));state.cleared.push(name);persist();console.log(`Cleared ${name}`);});
   await parallel([...plan.data].filter(([name])=>!state.inserted.includes(name)),async([name,rows])=>{
     if(rows.length)await retry(()=>db.collection(name).bulkWrite(rows.map(row=>({updateOne:{filter:{_id:row._id},update:{$setOnInsert:row},upsert:true}})),{ordered:false}));
     state.inserted.push(name);persist();console.log(`Prepared ${name}: ${rows.length}`);
   });
   await retry(()=>model('Term').updateOne({_id:plan.current._id},{$set:{advisingDeadline:plan.deadline,scheduleSwapDeadline:plan.deadline}},{timestamps:false}));
   const snapshot=EJSON.parse(zlib.gunzipSync(fs.readFileSync(state.backup)).toString());
   const fingerprint=rows=>crypto.createHash('sha256').update(EJSON.stringify([...rows].sort((a,b)=>String(a._id).localeCompare(String(b._id))))).digest('hex');
   if(fingerprint(await retry(()=>db.collection(preserved[0]).find().toArray()))!==fingerprint(snapshot.collections[preserved[0]]))throw Error('Course catalogue changed');
   const normalize=rows=>rows.map(row=>{const copy={...row};if(String(row._id)===String(plan.current._id)){delete copy.advisingDeadline;delete copy.scheduleSwapDeadline;}return copy;});
   if(fingerprint(normalize(await retry(()=>db.collection(preserved[1]).find().toArray())))!==fingerprint(normalize(snapshot.collections[preserved[1]])))throw Error('Unexpected term changes');
   for(const [name,rows]of plan.data)if(await retry(()=>db.collection(name).countDocuments())!==rows.length)throw Error(`Count mismatch: ${name}`);
   if(await retry(()=>model('Student').countDocuments({currentSemester:{$mod:[2,1]}})))throw Error('Odd-semester students remain');
   state.committed=true;persist();
 }
 writeGuide(state.backup);
 console.log(JSON.stringify({reset:'complete',backup:state.backup,guide:path.join(local,'TEST_GUIDE.md'),students:plan.cases.length}));
}
main().catch(error=>{console.error('Evaluation preparation failed:',error.name,error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g,'[database]'));process.exitCode=1}).finally(()=>mongoose.disconnect());
