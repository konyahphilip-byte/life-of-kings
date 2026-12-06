// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readBagPart,verifyBagReports} from '../scripts/bag-safety-plan.mjs';
const fixture=(part,count)=>({part,passed:true,failures:[],checks:Array.from({length:count},(_,n)=>({label:part+'-'+n,passed:true}))});
describe('required Bag browser coverage',()=>{
 it('keeps all coverage by default and rejects unknown parts',()=>{expect(readBagPart(undefined)).toBe('all');expect(()=>readBagPart('missing')).toThrow();});
 it('requires all three parts for complete coverage',()=>{expect(verifyBagReports([fixture('core',80),fixture('layout',110),fixture('recovery',4)]).complete).toBe(true);});
 it('does not describe one passing part as complete coverage',()=>{expect(verifyBagReports([fixture('recovery',4)]).complete).toBe(false);});
 it('rejects a truncated or failed part',()=>{expect(()=>verifyBagReports([fixture('core',79)])).toThrow();expect(()=>verifyBagReports([{...fixture('recovery',4),passed:false}])).toThrow();});
 it('rejects duplicates rather than inflating the total',()=>{expect(()=>verifyBagReports([fixture('recovery',4),fixture('recovery',4)])).toThrow();const r=fixture('core',80);r.checks[1].label=r.checks[0].label;expect(()=>verifyBagReports([r])).toThrow();});
 it('accepts an unchanged whole-suite report only with all194checks',()=>{expect(verifyBagReports([fixture('all',194)]).complete).toBe(true);expect(()=>verifyBagReports([fixture('all',193)])).toThrow();});
});
