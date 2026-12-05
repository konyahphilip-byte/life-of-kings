import {readFile} from 'node:fs/promises';
import {verifyBagReports} from './bag-safety-plan.mjs';
const paths=process.argv.slice(2),reports=await Promise.all(paths.map(async p=>JSON.parse(await readFile(p,'utf8'))));
const coverage=verifyBagReports(reports);
if(paths.length>1&&!coverage.complete)throw new Error('Combined report is incomplete');
console.log(JSON.stringify({passed:true,...coverage,scope:coverage.complete?'All194existing browser checks accounted for':'One required part only; other parts still required'},null,2));
