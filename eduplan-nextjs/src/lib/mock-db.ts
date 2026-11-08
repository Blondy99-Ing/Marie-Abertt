import Dexie,{type EntityTable} from 'dexie';
import {workspaceImportSchema,type WorkspaceImport} from './schemas';

export type WorkspaceRecord={id:string;schemaVersion:number;updatedAt:string;payload:WorkspaceImport};
export type ActivityRecord={id?:number;at:string;actor:string;action:string;scope:string};
class EduPlanDatabase extends Dexie{
 workspaces!:EntityTable<WorkspaceRecord,'id'>;activity!:EntityTable<ActivityRecord,'id'>;
 constructor(){super('eduplan-studio');this.version(1).stores({workspaces:'id,updatedAt',activity:'++id,at,actor,scope'})}
}
export const eduPlanDb=new EduPlanDatabase();
export interface WorkspaceRepository{save(payload:unknown):Promise<void>;load():Promise<WorkspaceImport|null>;log(action:string,scope:string,actor?:string):Promise<void>}
export const workspaceRepository:WorkspaceRepository={
 async save(payload){const valid=workspaceImportSchema.parse(payload);await eduPlanDb.workspaces.put({id:'demo',schemaVersion:1,updatedAt:new Date().toISOString(),payload:valid})},
 async load(){const record=await eduPlanDb.workspaces.get('demo');return record?workspaceImportSchema.parse(record.payload):null},
 async log(action,scope,actor='Administrateur démo'){await eduPlanDb.activity.add({at:new Date().toISOString(),actor,action,scope})}
};
