import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import spawn from 'cross-spawn';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const require=createRequire(import.meta.url),pkg=require('cross-spawn/package.json'),lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
assert.equal(pkg.version,'7.1.1','Use the fixed cross-spawn artifact for all three Windows advisories');
assert.equal(lock.packages['node_modules/cross-spawn'].version,'7.1.1');
const checks=['installed/locked fixed version'],literal=['plain','space value','quote"literal','backslash\\before"quote','& echo SHOULD_REMAIN_LITERAL','semi;=value'];
const result=spawn.sync(process.execPath,['-e','process.stdout.write(JSON.stringify(process.argv.slice(1)))',...literal],{encoding:'utf8',timeout:5000,shell:false});
assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),literal);checks.push('literal process arguments remain literal');
let windows='UNVERIFIED on '+process.platform;
if(process.platform==='win32'){
 const dir=await mkdtemp(join(tmpdir(),'ev-cross-spawn-')),script=join(dir,'args.cjs'),cmd=join(dir,'args.cmd');
 await writeFile(script,'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
 await writeFile(cmd,'@echo off\r\n"'+process.execPath+'" "'+script+'" %*\r\n');
 const values=['simple','with space','backslash\\before"quote','"& echo NOT_AN_ACTION','trailing\\'];
 const r=spawn.sync(cmd,values,{encoding:'utf8',timeout:5000,shell:false});
 assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),values);checks.push('Windows batch arguments preserved without executing shell metacharacters');
 windows='TESTED native Windows batch fixture';
}
console.log(JSON.stringify({passed:true,packageVersion:pkg.version,checks,windows,scope:'Fixed artifact/version and benign argument preservation. macOS/Linux do not certify native Windows behavior; no real user input or external operation.'},null,2));
