import {beforeEach,describe,expect,it} from 'vitest';
import {useEdu} from './store';

const session={id:'se1',subjectId:'s1',teacherId:'t1',groupId:'g-a',roomId:'r1',day:0,slot:0,locked:false};
describe('demandes de changement',()=>{
 beforeEach(()=>{useEdu.getState().reset();useEdu.getState().setSessions([session])});
 it('accepte un report compatible et conserve une trace',()=>{
  useEdu.getState().requestChange({sessionId:'se1',kind:'report',reason:'Séance reportée',targetDay:2,targetSlot:1});
  const id=useEdu.getState().changeRequests[0].id;
  expect(useEdu.getState().resolveChange(id,true).ok).toBe(true);
  expect(useEdu.getState().sessions[0].day).toBe(2);
  expect(useEdu.getState().changeRequests[0].status).toBe('approved');
 });
 it('refuse un changement de salle incompatible',()=>{
  useEdu.getState().requestChange({sessionId:'se1',kind:'salle',reason:'Travaux',targetRoomId:'r3'});
  const id=useEdu.getState().changeRequests[0].id;
  expect(useEdu.getState().resolveChange(id,true).ok).toBe(false);
  expect(useEdu.getState().changeRequests[0].status).toBe('pending');
 });
 it('conserve la séance si la demande est rejetée',()=>{
  useEdu.getState().requestChange({sessionId:'se1',kind:'annulation',reason:'Absence'});
  const id=useEdu.getState().changeRequests[0].id;
  expect(useEdu.getState().resolveChange(id,false).ok).toBe(true);
  expect(useEdu.getState().sessions).toHaveLength(1);
 });
});
