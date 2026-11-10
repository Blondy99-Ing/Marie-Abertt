import {beforeEach,describe,expect,it} from 'vitest';
import {useEdu} from './store';

describe('validation et historique de publication',()=>{
 beforeEach(()=>useEdu.getState().reset());
 it('suit le circuit brouillon → validation → approbation → publication',()=>{
  const s=useEdu.getState();
  expect(s.approvalStatus).toBe('draft');
  s.submitReview();expect(useEdu.getState().approvalStatus).toBe('review');
  s.approve();expect(useEdu.getState().approvalStatus).toBe('approved');
  s.publishVersion();expect(useEdu.getState().approvalStatus).toBe('published');
  expect(useEdu.getState().versions).toHaveLength(1);
 });
 it('conserve la version publiée après un ajustement',()=>{
  const s=useEdu.getState();
  s.setSessions([{id:'a',subjectId:'s1',teacherId:'t1',groupId:'g-a',roomId:'r1',day:0,slot:0,locked:false}]);
  s.submitReview();s.approve();s.publishVersion();
  useEdu.getState().updateSession('a',{day:1});
  expect(useEdu.getState().approvalStatus).toBe('draft');
  expect(useEdu.getState().versions[0].sessions[0].day).toBe(0);
  expect(useEdu.getState().sessions[0].day).toBe(1);
 });
 it('ne publie pas sans approbation',()=>{
  useEdu.getState().publishVersion();
  expect(useEdu.getState().versions).toHaveLength(0);
 });
 it('enregistre une demande de correction',()=>{
  useEdu.getState().submitReview();
  useEdu.getState().requestChanges('Corriger la salle');
  expect(useEdu.getState().approvalStatus).toBe('draft');
  expect(useEdu.getState().reviewComment).toBe('Corriger la salle');
 });
});
