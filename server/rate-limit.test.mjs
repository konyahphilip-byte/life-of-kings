import {describe,it,expect,afterEach} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRateLimitStore} from './rate-limit-store.mjs';
const resources=[];
afterEach(async()=>{for(const r of resources.splice(0).reverse())await r.close();});
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'ev-admission-')),path=join(dir,'domain.sqlite'),db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL;CREATE TABLE rate_limit_buckets(bucket_key TEXT PRIMARY KEY,window_started_at TEXT NOT NULL,expires_at TEXT NOT NULL,hits INTEGER NOT NULL CHECK(hits>=0));CREATE TABLE domain_changes(id INTEGER);');
 resources.push({close:()=>db.close()});return{path,db};
}
async function store(f,clock){const s=await createRateLimitStore({dbPath:f.path,legacyDb:f.db,clock});resources.push(s);return s;}
const digest=k=>createHash('sha256').update('ecovibes:rate-limit:'+k).digest('hex');
describe('rollback-independent admission',()=>{
 it('retains rejects while an unrelated domain transaction rolls back',async()=>{
  const f=fixture(),s=await store(f);f.db.exec('BEGIN IMMEDIATE;INSERT INTO domain_changes VALUES(1)');
  await s.limit('actor',2,60000);f.db.exec('ROLLBACK');
  await s.limit('actor',2,60000);
  await expect(s.limit('actor',2,60000)).rejects.toMatchObject({status:429,code:'rate_limited'});
  expect(f.db.prepare('SELECT count(*) n FROM domain_changes').get().n).toBe(0);
 });
 it('does not join the main database write lock',async()=>{
  const f=fixture(),s=await store(f);f.db.exec('BEGIN IMMEDIATE');
  try{await expect(s.limit('independent',1,60000)).resolves.toBeUndefined();await expect(s.limit('independent',1,60000)).rejects.toMatchObject({status:429});}finally{f.db.exec('ROLLBACK');}
 });
 it('retains quota across restart and independent connections',async()=>{
  const f=fixture(),s=await store(f);await s.limit('restart',2,60000);await s.close();resources.pop();
  const t=await store(f),u=await store(f);await t.limit('restart',2,60000);
  await expect(u.limit('restart',2,60000)).rejects.toMatchObject({status:429});
 });
 it('imports an active legacy quota once without resetting durable admissions',async()=>{
  const f=fixture();f.db.prepare('INSERT INTO rate_limit_buckets VALUES(?,?,?,?)').run(digest('legacy'),new Date(1000).toISOString(),new Date(61000).toISOString(),1);
  const s=await store(f,()=>2000);await s.limit('legacy',2,60000);await s.close();resources.pop();
  const t=await store(f,()=>3000);await expect(t.limit('legacy',2,60000)).rejects.toMatchObject({status:429});
 });
 it('starts a new fixed window only after expiry',async()=>{
  const f=fixture();let time=1000;const s=await store(f,()=>time);await s.limit('window',1,1000);
  time=1999;await expect(s.limit('window',1,1000)).rejects.toMatchObject({status:429});time=2000;await s.limit('window',1,1000);
  await expect(s.limit('window',1,1000)).rejects.toMatchObject({status:429});
 });
 it('preserves caller-specific rejection codes/messages',async()=>{
  const s=await store(fixture());await s.limit('daily',1,60000);
  await expect(s.limit('daily',1,60000,{code:'daily_limit',message:'Daily free limit reached.'})).rejects.toMatchObject({status:429,code:'daily_limit',message:'Daily free limit reached.'});
 });
 it('fails closed with a safe error if durable accounting is unavailable',async()=>{
  const s=await store(fixture());await s.close();resources.pop();
  await expect(s.limit('closed',1,60000)).rejects.toMatchObject({status:503,code:'rate_limiter_unavailable'});
 });
});
