import {describe,expect,it} from 'vitest';
import {campaignSubjects,conflicts,generateSchedule,sampleNodes,sampleRooms,sampleSubjects,sampleTeachers,scheduleCoverage} from './store';

const campaign={name:'Test',year:'2026',period:'S1',scopeIds:['camp-dla'],mode:'auto' as const,maxConsecutive:4,breakMinutes:15,prioritizePreferences:true,balanceDays:true};

describe('planification simulée',()=>{
 it('place les deux séances nécessaires pour une matière de 4 h',()=>{
  const result=generateSchedule(sampleTeachers,[sampleSubjects[0]],sampleRooms,[],campaign);
  expect(result.unplaced).toEqual([]);
  expect(result.sessions).toHaveLength(2);
  expect(scheduleCoverage([sampleSubjects[0]],result.sessions)[0].missing).toBe(0);
  expect(conflicts(result.sessions)).toEqual([]);
 });
 it('signale explicitement les heures impossibles à placer',()=>{
  const result=generateSchedule(sampleTeachers,[sampleSubjects[0]],[],[],campaign);
  expect(result.sessions).toHaveLength(0);
  expect(result.unplaced.join(' ')).toContain('4 h');
  expect(scheduleCoverage([sampleSubjects[0]],result.sessions)[0].missing).toBe(4);
 });
 it('conserve les séances verrouillées sans doubler les volumes',()=>{
  const first=generateSchedule(sampleTeachers,[sampleSubjects[0]],sampleRooms,[],campaign);
  const locked={...first.sessions[0],locked:true};
  const again=generateSchedule(sampleTeachers,[sampleSubjects[0]],sampleRooms,[locked],campaign);
  expect(again.sessions).toHaveLength(2);
  expect(again.sessions.find(s=>s.id===locked.id)?.locked).toBe(true);
 });
 it('limite les matières aux descendants du périmètre',()=>{
  expect(campaignSubjects(sampleNodes,sampleSubjects,campaign)).toHaveLength(sampleSubjects.length);
  expect(campaignSubjects(sampleNodes,sampleSubjects,{...campaign,scopeIds:['camp-yde']})).toEqual([]);
 });
});
