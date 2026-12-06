import {DatabaseSync} from 'node:sqlite';
import {Pool} from 'pg';
import {createHash} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';

const schema=`
CREATE TABLE IF NOT EXISTS rate_limit_buckets(
 bucket_key TEXT PRIMARY KEY,window_started_at TEXT NOT NULL,expires_at TEXT NOT NULL,
 hits INTEGER NOT NULL CHECK(hits>=0));
CREATE INDEX IF NOT EXISTS rate_limit_buckets_expiry ON rate_limit_buckets(expires_at);
CREATE TABLE IF NOT EXISTS rate_limit_store_meta(id INTEGER PRIMARY KEY CHECK(id=1));
`;
const admission=`INSERT INTO rate_limit_buckets(bucket_key,window_started_at,expires_at,hits)
 VALUES(?,?,?,1)
 ON CONFLICT(bucket_key) DO UPDATE SET
 hits=CASE WHEN rate_limit_buckets.expires_at<=excluded.window_started_at THEN 1 ELSE rate_limit_buckets.hits+1 END,
 window_started_at=CASE WHEN rate_limit_buckets.expires_at<=excluded.window_started_at THEN excluded.window_started_at ELSE rate_limit_buckets.window_started_at END,
 expires_at=CASE WHEN rate_limit_buckets.expires_at<=excluded.window_started_at THEN excluded.expires_at ELSE rate_limit_buckets.expires_at END
 RETURNING hits`;
const unavailable=()=>Object.assign(new Error('Request protection is temporarily unavailable. Try again later.'),{status:503,code:'rate_limiter_unavailable'});

// Admission must never inherit a domain transaction or exhaust that transaction's pool.
// SQLite needs a separate file: another connection to the domain file still waits on its writer.
export async function createRateLimitStore({dbPath,legacyDb,postgresConfig,clock=Date.now}={}){
 let db,pool,closed=false;
 if(postgresConfig){
  pool=new Pool({...postgresConfig,max:1,connectionTimeoutMillis:5000,query_timeout:5000});
 }else{
  if(typeof dbPath!=='string'||!dbPath||dbPath===':memory:')throw new Error('A durable SQLite database path is required for request protection.');
  const path=dbPath+'.limits.sqlite';mkdirSync(dirname(path),{recursive:true});
  db=new DatabaseSync(path);chmodSync(path,0o600);
  db.exec('PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;'+schema);
  // Preserve active legacy admissions once. Later restarts must not reset the authoritative store.
  db.exec('BEGIN IMMEDIATE');
  try{
   if(!db.prepare('SELECT 1 FROM rate_limit_store_meta WHERE id=1').get()){
    const stamp=new Date(clock()).toISOString();
    const exists=legacyDb?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rate_limit_buckets'").get();
    if(exists)for(const row of legacyDb.prepare('SELECT * FROM rate_limit_buckets WHERE expires_at>?').all(stamp))
     db.prepare('INSERT INTO rate_limit_buckets VALUES(?,?,?,?) ON CONFLICT(bucket_key) DO NOTHING').run(row.bucket_key,row.window_started_at,row.expires_at,row.hits);
    db.prepare('INSERT INTO rate_limit_store_meta VALUES(1)').run();
   }
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');db.close();throw error;}
 }
 async function query(sql,values=[]){
  if(closed)throw unavailable();
  if(pool){let n=0;return (await pool.query(sql.replace(/\?/g,()=>'$'+(++n)),values)).rows[0];}
  return db.prepare(sql).get(...values);
 }
 return {
  async limit(key,maximum,windowMs,failure={}){
   if(typeof key!=='string'||!key||!Number.isSafeInteger(maximum)||maximum<1||!Number.isSafeInteger(windowMs)||windowMs<1)throw new TypeError('Invalid request protection policy.');
   const time=clock(),stamp=new Date(time).toISOString(),end=new Date(time+windowMs).toISOString();
   const bucketKey=createHash('sha256').update('ecovibes:rate-limit:'+key).digest('hex');
   let bucket;
   try{bucket=await query(admission,[bucketKey,stamp,end]);}catch{throw unavailable();}
   const hits=Number(bucket?.hits);
   if(!Number.isSafeInteger(hits)||hits<1)throw unavailable();
   if(hits>maximum)throw Object.assign(new Error(failure.message||'Too many attempts. Wait before trying again.'),{status:429,code:failure.code||'rate_limited'});
  },
  async cleanup(){try{await query('DELETE FROM rate_limit_buckets WHERE expires_at<=?',[new Date(clock()).toISOString()]);}catch{throw unavailable();}},
  async close(){if(closed)return;closed=true;if(pool)await pool.end();else db.close();}
 };
}
