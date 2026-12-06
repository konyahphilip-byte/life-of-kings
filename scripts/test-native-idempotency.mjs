import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import sharp from 'sharp';
const candidate=fileURLToPath(new URL('../',import.meta.url));
const root=process.env.NATIVE_APP_ROOT||candidate;
const evidence=process.env.IDEMPOTENCY_EVIDENCE_ROOT||resolve(candidate,'work/execution-safety/idempotency');
if(process.platform==='darwin')assert(resolve(evidence).startsWith('/Volumes/EcoVibesSSD/EcoVibes-Development/'));
await mkdir(evidence,{recursive:true});const dir=await mkdtemp(resolve(evidence,'run-')),dbPath=resolve(dir,'synthetic.sqlite');
const sourceRevision=execFileSync('git',['--no-optional-locks','-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceHashes={};
for(const file of ['server/index.mjs','server/commerce/native-studio.mjs','server/commerce/native-schema.mjs'])sourceHashes[file]=createHash('sha256').update(await readFile(resolve(root,file))).digest('hex');
let origin,exited=false,log='',db,failure=null;const results=[],observations=[];
const child=spawn(process.execPath,['--import','./scripts/chale-test-provider.mjs','server/index.mjs'],{cwd:root,env:{PATH:process.env.PATH,TMPDIR:process.env.TMPDIR,NODE_ENV:'test',PORT:'0',ECOVIBES_DB_PATH:dbPath,ECOVIBES_MEDIA_LOCAL_ROOT:resolve(dir,'media'),OPENAI_ENV_FILE:'',SUPABASE_URL:'',DATABASE_URL:'',AI_PROVIDER_KEY:'synthetic-chale-http-fixture',ECOVIBES_M01_ENABLED:'true',ECOVIBES_PUBLIC_TRENDS_DISABLED:'true',CHALE_SMOKE_CAPTURE:resolve(dir,'unused.jsonl')},stdio:['ignore','pipe','pipe','ipc']});
child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);child.on('exit',()=>exited=true);child.on('message',m=>{if(m?.event==='chale-smoke-ready')origin='http://127.0.0.1:'+m.port;});
async function request(actor,method,path,body){const r=await fetch(origin+'/api/v1'+path,{method,redirect:'manual',signal:AbortSignal.timeout(5000),headers:{...(actor?{cookie:actor.cookie,'X-CSRF-Token':actor.csrfToken}:{}),...(body?{'Content-Type':'application/json',Origin:origin}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
async function ok(actor,method,path,body,status=200){const r=await request(actor,method,path,body);assert.equal(r.status,status,JSON.stringify({method,path,expected:status,actual:r.status,error:r.data.error}));return r;}
async function account(name){const r=await ok(null,'POST','/auth/register',{ecoId:name,displayName:name,password:'Synthetic-proof-only-DoNotReuse!42'});const a={...r.data,cookie:r.cookie};await ok(a,'POST','/identity/roles',{role:'seller'});return a;}
async function check(id,work){try{await work();results.push({id,passed:true});}catch(e){results.push({id,passed:false,message:e.message,stack:e.stack});}}
const fields={title:'Original isolated tee',description:'Original synthetic immutable creation test.',categoryId:'fashion',priceMinor:22000,availability:'in_stock',stock:3,variants:[],gallery:[],collection:'Original collection'};
try{
 const deadline=Date.now()+15000;while(!origin&&!exited&&Date.now()<deadline)await delay(40);assert(origin,'Isolated API did not start: '+log);db=new DatabaseSync(dbPath);
 const seller=await account('idem.owner'),outsider=await account('idem.other'),manager=await account('idem.manager');
 const shop=(await ok(seller,'POST','/studio/shops',{requestId:randomUUID(),name:'Synthetic replay shop',slug:'synthetic-replay-shop'})).data.shop,path='/studio/shops/'+shop.id+'/products';
 const original={requestId:randomUUID(),...fields},first=(await ok(seller,'POST',path,original)).data.product;
 const count=()=>Number(db.prepare('SELECT count(*) n FROM products').get().n);
 await check('identical retry returns one product',async()=>{const r=await ok(seller,'POST',path,original);assert.equal(r.data.product.id,first.id);assert.equal(count(),1);});
 for(const [field,value]of [['title','Changed valid title'],['description','Changed valid description'],['priceMinor',23000],['categoryId','home'],['stock',9],['variants',[{id:'medium',label:'Medium',priceMinor:22000,stock:3}]],['availability','made_to_order'],['collection','Changed collection']])await check('changed '+field+' conflicts',async()=>{const r=await request(seller,'POST',path,{...original,[field]:value});observations.push({field,expectedStatus:409,actualStatus:r.status,error:r.data.error,returnedProductId:r.data.product?.id});assert.equal(r.status,409);assert.equal(count(),1);});
 const image=await sharp({create:{width:16,height:16,channels:3,background:'#008060'}}).png().toBuffer();
 const uploaded=(await ok(seller,'POST','/studio/shops/'+shop.id+'/photos',{mimeType:'image/png',data:image.toString('base64'),rightsConfirmed:true})).data.photo;
 await check('valid owned uploaded gallery change conflicts',async()=>{const r=await request(seller,'POST',path,{...original,gallery:[{assetId:uploaded.id,alt:'Original synthetic square'}]});assert.equal(r.status,409);assert.equal(count(),1);});
 await check('same fields in another property order remain identical',async()=>{const r=await ok(seller,'POST',path,Object.fromEntries(Object.entries(original).reverse()));assert.equal(r.data.product.id,first.id);assert.equal(count(),1);});
 const editedFields={...fields,title:'Edited later draft'},edited=(await ok(seller,'PATCH','/studio/products/'+first.id,{revision:first.revision,...editedFields})).data.product;
 await check('original retry after edit retains identity without reverting edit',async()=>{const r=await ok(seller,'POST',path,original);assert.equal(r.data.product.id,first.id);const current=(await ok(seller,'GET','/studio/products/'+first.id)).data.product;assert.equal(current.title,editedFields.title);assert.equal(current.revision,edited.revision);assert.equal(count(),1);});
 await check('current edited values cannot adopt old creation key',async()=>{const r=await request(seller,'POST',path,{requestId:original.requestId,...editedFields});assert.equal(r.status,409);assert.equal(count(),1);});
 await check('unrelated account cannot replay another shop key',async()=>{await ok(outsider,'POST',path,original,404);assert.equal(count(),1);});
 db.prepare("INSERT INTO m01_shop_members(shop_id,user_id,role,status) VALUES(?,?,'product_manager','active')").run(shop.id,manager.user.id);
 await check('different authorized manager cannot adopt creator request key',async()=>{const r=await request(manager,'POST',path,original);assert.equal(r.status,409);assert.equal(count(),1);});
 db.prepare("UPDATE m01_shop_members SET status='revoked' WHERE shop_id=? AND user_id=?").run(shop.id,manager.user.id);
 await check('revoked manager cannot replay',async()=>{await ok(manager,'POST',path,original,404);});
 await check('concurrent identical requests create one product',async()=>{const input={requestId:randomUUID(),...fields},before=count();const rr=await Promise.all([request(seller,'POST',path,input),request(seller,'POST',path,input)]);assert.deepEqual(rr.map(r=>r.status),[200,200]);assert.equal(rr[0].data.product.id,rr[1].data.product.id);assert.equal(count(),before+1);});
 await check('concurrent changed requests have one winner and one conflict',async()=>{const requestId=randomUUID(),before=count();const rr=await Promise.all(['Concurrent A','Concurrent B'].map(title=>request(seller,'POST',path,{requestId,...fields,title})));observations.push({case:'concurrent changed',statuses:rr.map(r=>r.status)});assert.deepEqual(rr.map(r=>r.status).sort(),[200,409]);assert.equal(count(),before+1);});
 const legacyId=randomUUID(),legacyKey=randomUUID(),stamp=new Date().toISOString();
 db.prepare("INSERT INTO products(id,seller_id,name,description,category,currency,price_minor,stock,variants_json,fulfillment_type,status,created_at,updated_at) VALUES(?,?,?,?,'fashion','GHS',22000,3,'[]','own_inventory','paused',?,?)").run(legacyId,seller.user.id,fields.title,fields.description,stamp,stamp);
 db.prepare("INSERT INTO m01_product_publication(product_id,shop_id,availability,collection_name,created_by,request_id,updated_at) VALUES(?,?,'in_stock',?,?,?,?)").run(legacyId,shop.id,fields.collection,seller.user.id,legacyKey,stamp);
 await check('historical record without trustworthy original receipt fails closed',async()=>{const before=count();const r=await request(seller,'POST',path,{requestId:legacyKey,...fields});assert.equal(r.status,409);assert.equal(count(),before);});
 await check('guest cannot replay',async()=>{await ok(null,'POST',path,original,401);});
 await check('no order/payment mutation and unchanged original stock',async()=>{assert.equal(db.prepare('SELECT count(*) n FROM orders').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM payments').get().n,0);assert.equal(db.prepare('SELECT stock FROM products WHERE id=?').get(first.id).stock,3);});
 await ok(seller,'POST','/auth/logout',{});await check('revoked owner session cannot replay',async()=>{await ok(seller,'POST',path,original,401);});
}catch(e){failure={message:e.message,stack:e.stack};}finally{
 db?.close();child.kill('SIGTERM');for(let n=0;n<100&&!exited;n++)await delay(20);if(!exited)child.kill('SIGKILL');await writeFile(resolve(dir,'server.log'),log);
 const report={sourceRevision,sourceHashes,results,observations,passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed).length,failure,evidenceDirectory:dir,scope:'Real HTTP/auth/SQLite, synthetic accounts, no provider/finance/hosted acceptance.'};await writeFile(resolve(dir,'report.json'),JSON.stringify(report,null,2)+'\n');await writeFile(resolve(dir,'command.json'),JSON.stringify({executable:process.execPath,args:process.argv.slice(1),cwd:process.cwd(),appRoot:root,nodeVersion:process.version},null,2)+'\n');console.log(JSON.stringify({...report,results:report.results.filter(r=>!r.passed)},null,2));if(failure||report.failed)process.exitCode=1;
}
