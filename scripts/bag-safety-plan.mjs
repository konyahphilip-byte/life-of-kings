import assert from 'node:assert/strict';
export const BAG_PART_COUNTS=Object.freeze({core:80,layout:110,recovery:4,all:194});
export function readBagPart(value='all'){assert(Object.hasOwn(BAG_PART_COUNTS,value),'Unknown Bag safety part; use all, core, layout or recovery');return value;}
export function verifyBagReports(reports){
 assert(Array.isArray(reports)&&reports.length>0,'Provide actual browser reports');
 const parts=new Set(),labels=new Set();let count=0;
 for(const report of reports){
  const part=readBagPart(report.part);
  assert(!parts.has(part),'Duplicate Bag part');parts.add(part);
  assert(report.passed===true&&Array.isArray(report.failures)&&report.failures.length===0,'Bag part failed or incomplete');
  assert(Array.isArray(report.checks)&&report.checks.length===BAG_PART_COUNTS[part],'Missing Bag checks');
  for(const check of report.checks){assert(check.passed===true&&typeof check.label==='string'&&check.label.length>0,'Invalid Bag check');assert(!labels.has(check.label),'Duplicate Bag check');labels.add(check.label);count++;}
 }
 assert(!parts.has('all')||parts.size===1,'Do not mix whole-suite and partial reports');
 const complete=parts.has('all')||['core','layout','recovery'].every(part=>parts.has(part));
 if(complete)assert.equal(count,194,'Complete coverage requires all194checks');
 return {complete,checks:count,parts:[...parts]};
}
