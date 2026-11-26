const path=require('node:path'),fs=require('node:fs');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
async function main(){
 const status={checkedAt:new Date().toISOString(),email:{configured:Boolean(process.env.EMAIL_USER&&process.env.EMAIL_APP_PASSWORD),verified:false},payments:{configured:require('../services/paymentGateway').configured(),webhookConfigured:Boolean(process.env.STRIPE_WEBHOOK_SECRET),verified:false},calendar:{configured:require('../services/googleCalendarService').isConfigured(),userConnectionRequired:true,verified:false}};
 await Promise.all([
  (async()=>{if(!status.email.configured)return;const transport=require('nodemailer').createTransport({host:'smtp.gmail.com',port:465,secure:true,connectionTimeout:8000,greetingTimeout:8000,socketTimeout:8000,auth:{user:process.env.EMAIL_USER,pass:process.env.EMAIL_APP_PASSWORD.replace(/\s/g,'')}});try{await transport.verify();status.email.verified=true;}catch(e){status.email.error=e.code||e.name;}finally{transport.close();}})(),
  (async()=>{if(!status.payments.configured)return;try{const response=await fetch('https://api.stripe.com/v1/account',{headers:{Authorization:`Bearer ${process.env.STRIPE_SECRET_KEY}`},signal:AbortSignal.timeout(10000)});status.payments.verified=response.ok;status.payments.httpStatus=response.status;}catch(e){status.payments.error=e.name;}})(),
 ]);
 const folder=path.join(__dirname,'../.evaluation');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'integration-status.json'),JSON.stringify(status,null,2));
 console.log(JSON.stringify(status,null,2));
}
main().catch(e=>{console.error(e.name);process.exitCode=1});
