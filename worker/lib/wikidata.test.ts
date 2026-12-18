import {describe,expect,it} from 'vitest';
import {encyclopediaQuery,parseEncyclopedia} from './wikidata';
const v=(value:string)=>({value});
const entity=(q:string)=>v('http://www.wikidata.org/entity/'+q);
const row={work:entity('Q1'),kind:v('voice'),item:entity('Q2'),itemLabel:v('Name'),role:entity('Q3'),roleLabel:v('Role')};
describe('Wikidata encyclopedia',()=>{
 it('uses exact numeric MAL property and rejects invalid input',()=>{expect(encyclopediaQuery(20)).toContain('wdt:P4086 "20"');expect(encyclopediaQuery(NaN)).toBeNull();});
 it('deduplicates explicit voice roles and rejects fake entity URLs',()=>expect(parseEncyclopedia({results:{bindings:[row,row,{...row,item:v('https://evil.invalid/Q9')}]}})).toEqual({state:'available',workId:'Q1',facts:[{id:'Q2',kind:'voice',name:'Name',role:{id:'Q3',name:'Role'}}]}));
 it('does not associate different works',()=>expect(parseEncyclopedia({results:{bindings:[row,{...row,work:entity('Q9')}]}}).state).toBe('ambiguous'));
 it('distinguishes no data and invalid response',()=>{expect(parseEncyclopedia({results:{bindings:[{work:entity('Q1')}]}})).toMatchObject({state:'no_data',workId:'Q1'});expect(parseEncyclopedia({}).state).toBe('unavailable');});
 it('never guesses an unnamed character or actor',()=>expect(parseEncyclopedia({results:{bindings:[{...row,itemLabel:v('Q2')}]}}).facts).toEqual([]));
});
