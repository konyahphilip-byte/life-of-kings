import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,chmod,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {createRateLimitStore} from '../server/rate-limit-store.mjs';
assert(process.env.PG_BINDIR,'Use existing disposable PostgreSQL binaries, never a hosted URL.');
const dir=await mkdtemp(join(tmpdir(),'ev-limits-pg-'));await chmod(dir,0o700);
const bin=process.env.PG_BINDIR,data=join(dir,'data'),port=54856;
const out=process.env.ECOVIBES_EVIDENCE_DIR||resolve('work/execution-safety');await mkdir(out,{recursive:true});
const reportDir=await mkdtemp(join(out,'admission-pg-')),results=[],clients=[],stores=[];let engine,log='',failure;
function command(name,args){const r=spawnSync(join(bin,name),args,{encoding:'utf8',timeout:20000,env:{PATH:process.env.PATH,LC_ALL:'C',TMPDIR:process.env.TMPDIR}});assert.equal(r.status,0,r.stderr||r.stdout);return r.stdout;}
async function connect(user='postgres'){const c=new pg.Client({host:dir,port,user,database:'postgres',ssl:false,connectionTimeoutMillis:3000,query_timeout:7000});c.on('error',()=>{});await c.connect();clients.push(c);return c;}
async function check(label,fn){try{await fn();results.push({label,passed:true});}catch(e){results.push({label,passed:false,message:e.message});throw e;}}
async function store(){const s=await createRateLimitStore({postgresConfig:{host:dir,port,user:'ecovibes_api_runtime',database:'postgres',ssl:false}});stores.push(s);return s;}
try{
 const version=command('postgres',['--version']).trim();
 command('initdb',['-D',data,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-instructions']);
 engine=spawn(join(bin,'postgres'),['-D',data,'-k',dir,'-h','','-p',String(port)],{env:{PATH:process.env.PATH,LC_ALL:'C',TMPDIR:process.env.TMPDIR},stdio:['ignore','pipe','pipe']});
 engine.stdout.on('data',b=>log+=b);engine.stderr.on('data',b=>log+=b);
 let admin;for(let n=0;n<200&&!admin;n++){try{admin=await connect();}catch{await delay(25);}}assert(admin,'Disposable PostgreSQL failed to start.');
 await admin.query("CREATE TABLE rate_limit_buckets(bucket_key text PRIMARY KEY,window_started_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,hits integer NOT NULL CHECK(hits>=0));CREATE TABLE domain_changes(id integer);CREATE ROLE ecovibes_api_runtime LOGIN;ALTER TABLE rate_limit_buckets ENABLE ROW LEVEL SECURITY;GRANT SELECT,INSERT,UPDATE,DELETE ON rate_limit_buckets,domain_changes TO ecovibes_api_runtime;CREATE POLICY runtime_limits ON rate_limit_buckets TO ecovibes_api_runtime USING(true) WITH CHECK(true)");
 const domain=await connect('ecovibes_api_runtime'),a=await store(),b=await store();
 await check('admission survives a real PostgreSQL domain rollback',async()=>{
  await domain.query('BEGIN');await domain.query('INSERT INTO domain_changes VALUES(1)');await a.limit('rollback',2,60000);await domain.query('ROLLBACK');
  assert.equal((await admin.query('SELECT count(*) n FROM domain_changes')).rows[0].n,'0');
  await b.limit('rollback',2,60000);await assert.rejects(a.limit('rollback',2,60000),e=>e.status===429);
 });
 await check('independent connections enforce one atomic quota under concurrency',async()=>{
  const r=await Promise.allSettled(Array.from({length:30},(_,i)=>(i%2?a:b).limit('concurrent',5,60000)));
  assert.equal(r.filter(x=>x.status==='fulfilled').length,5);assert.equal(r.filter(x=>x.status==='rejected'&&x.reason.status===429).length,25);
 });
 await check('store restart does not restore spent budget',async()=>{
  await a.limit('restart',1,60000);await a.close();const c=await store();await assert.rejects(c.limit('restart',1,60000),e=>e.status===429);
 });
 await check('expired bucket resets atomically without affecting another actor',async()=>{
  await b.limit('expiry',1,60000);await admin.query("UPDATE rate_limit_buckets SET expires_at='2000-01-01' WHERE bucket_key=encode(sha256(convert_to('ecovibes:rate-limit:expiry','UTF8')),'hex')");
  await b.limit('expiry',1,60000);await assert.rejects(b.limit('concurrent',5,60000),e=>e.status===429);
 });
 await check('database permission failure rejects protected work with safe503',async()=>{
  await admin.query('REVOKE INSERT,UPDATE ON rate_limit_buckets FROM ecovibes_api_runtime');
  await assert.rejects(b.limit('denied',1,60000),e=>e.status===503&&e.code==='rate_limiter_unavailable'&&!e.message.includes('permission denied'));
 });
 results.push({label:'PostgreSQL version',version,passed:true});
}catch(e){failure={message:e.message,stack:e.stack};}
finally{
 for(const s of stores)await s.close().catch(()=>{});
 for(const c of clients)await c.end().catch(()=>{});
 if(engine)command('pg_ctl',['-D',data,'-m','fast','-w','stop']);
 const report={passed:!failure&&results.every(r=>r.passed),results,failure,disposableData:dir,scope:'Actual disposable PostgreSQL, runtime role/RLS, independent accounting connections, rollback and concurrent quotas; no hosted connection/migration.'};
 await writeFile(join(reportDir,'report.json'),JSON.stringify(report,null,2));await writeFile(join(reportDir,'server.log'),log);console.log(JSON.stringify({...report,reportDir},null,2));if(!report.passed)process.exitCode=1;
}
