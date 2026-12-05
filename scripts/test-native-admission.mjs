import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const candidate=fileURLToPath(new URL('../',import.meta.url));
const root=process.env.NATIVE_APP_ROOT||candidate;
const output=process.env.ECOVIBES_TEST_OUTPUT||resolve(candidate,'work/native-admission');
await mkdir(output,{recursive:true});const out=await mkdtemp(resolve(output,'http-'));
const dbPath=resolve(out,'synthetic.sqlite');let origin,exited=false,log='',failure=null;const statuses=[];
const child=spawn(process.execPath,['--import','./scripts/chale-test-provider.mjs','server/index.mjs'],{
 cwd:root,env:{PATH:process.env.PATH,TMPDIR:process.env.TMPDIR,NODE_ENV:'test',PORT:'0',ECOVIBES_DB_PATH:dbPath,
 ECOVIBES_MEDIA_LOCAL_ROOT:resolve(out,'media'),OPENAI_ENV_FILE:'',SUPABASE_URL:'',DATABASE_URL:'',
 AI_PROVIDER_KEY:'synthetic-chale-http-fixture',ECOVIBES_M01_ENABLED:'true',ECOVIBES_PUBLIC_TRENDS_DISABLED:'true',
 CHALE_SMOKE_CAPTURE:resolve(out,'unused.jsonl')},stdio:['ignore','pipe','pipe','ipc']});
child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
child.on('exit',()=>exited=true);child.on('message',m=>{if(m?.event==='chale-smoke-ready')origin='http://127.0.0.1:'+m.port;});
async function request(actor,method,path,body){
 const r=await fetch(origin+'/api/v1'+path,{method,redirect:'manual',signal:AbortSignal.timeout(5000),
 headers:{...(actor?{cookie:actor.cookie,'X-CSRF-Token':actor.csrfToken}:{}),...(body?{'Content-Type':'application/json',Origin:origin}:{})},
 body:body?JSON.stringify(body):undefined});const data=await r.json();return {status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
try{
 const deadline=Date.now()+15000;while(!origin&&!exited&&Date.now()<deadline)await delay(40);
 assert(origin,'Owned API did not start: '+log);
 const registration=await request(null,'POST','/auth/register',{ecoId:'admission.synthetic',displayName:'Synthetic admission fixture',password:'Synthetic-proof-only-Not-for-production!42'});
 assert.equal(registration.status,200);const actor={...registration.data,cookie:registration.cookie};
 assert.equal((await request(actor,'POST','/identity/roles',{role:'seller'})).status,200);
 assert.equal((await request(actor,'GET','/studio/shops')).status,200);
 for(let n=0;n<121;n++)statuses.push((await request(actor,'POST','/studio/shops',{requestId:randomUUID(),name:'Rejected synthetic request',slug:'x'})).status);
 assert.equal(statuses[0],400,'Fixture must hit real shop validation before quota exhaustion');
 const first=statuses.indexOf(429);
 assert.equal(first,119,'The existing120/minute quota must count the initial read and every rejected operation');
 assert(statuses.slice(0,119).every(s=>s===400),'Every permitted invalid request reaches validation');
 assert(statuses.slice(first).every(s=>s===429),'After quota exhaustion subsequent attempts must stay denied');
 assert.equal((await request(actor,'GET','/studio/shops')).status,429,'Exhausted quota must also deny valid reads');
}catch(error){failure={message:error.message,stack:error.stack};}
finally{
 if(!exited){child.kill('SIGTERM');const deadline=Date.now()+5000;while(!exited&&Date.now()<deadline)await delay(20);if(!exited){child.kill('SIGKILL');failure??={message:'Owned API did not shut down cleanly'};}}
 const hashes={};for(const name of ['server/index.mjs','server/commerce/native-studio.mjs'])hashes[name]=createHash('sha256').update(await readFile(resolve(root,name))).digest('hex');
 const report={sourceRevision:execFileSync('git',['--no-optional-locks','-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceRoot:root,
 test:'Rejected native requests consume durable admission',passed:failure?0:1,failed:failure?1:0,statuses,failure,hashes,output:out,
 scope:'Actual loopback HTTP/auth/SQLite synthetic fixture; no dependence on internal rate-table location, no real credentials, provider calls, production database or financial operation.'};
 await writeFile(resolve(out,'server.log'),log);await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));if(failure)process.exitCode=1;
}
