const fs=require('node:fs'),path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const m=require('mongoose'),Student=require('../models/Student'),Swap=require('../models/SwapRequest');
const folder=path.join(__dirname,'../.evaluation');
async function main(){
 await m.connect(process.env.MONGODB_URI||process.env.MONGO_URI,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000});
 const result=await Student.updateMany({},{$set:{role:'student'}},{runValidators:true});
 const hana=await Student.findOne({fullName:'Hana Samir'}).select('_id').lean();
 await Swap.updateOne({student:hana._id,status:'Completed'},{$set:{currentGroup:'11',completedGroup:'1',desiredGroups:['1']}});
 const {EJSON}=require('bson');const file=path.join(folder,'prepared.ejson');const plan=EJSON.parse(fs.readFileSync(file,'utf8'));
 for(const [name,rows]of plan.data){if(name==='users')for(const row of rows)if(row.__t==='Student')row.role='student';if(name==='swaprequests')for(const row of rows)if(String(row.student)===String(hana._id)&&row.status==='Completed'){row.currentGroup='11';row.completedGroup='1';row.desiredGroups=['1'];}}
 for(const entry of plan.cases)entry.student.role='student';
 fs.writeFileSync(file,EJSON.stringify(plan));
 const credentials=JSON.parse(fs.readFileSync(path.join(folder,'credentials.json'),'utf8'));
 const quote=value=>`"${String(value??'').replace(/"/g,'""')}"`;
 const rows=[['Name','Role','Student ID','Email','Password','Case'],...credentials.staff.map(a=>[a.name,a.advisor?'Advisor':a.role,'',a.email,'1234','']),...credentials.students.map(s=>[s.name,'Student',s.id,s.email,'1234',s.scenario])];
 fs.writeFileSync(path.join(folder,'credentials.csv'),'\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\n'));
 const guide=path.join(folder,'TEST_GUIDE.md');fs.appendFileSync(guide,'\nSpring 2026–2027 was also marked current with user approval. Log out and sign in again after the reset. Credentials are also in credentials.csv.\n');
 console.log(JSON.stringify({studentsMatched:result.matchedCount,rolesUpdated:result.modifiedCount,credentials:path.join(folder,'credentials.csv')},null,2));
}
main().catch(e=>{console.error('Account finalization failed:',e.name);process.exitCode=1}).finally(()=>m.disconnect());
