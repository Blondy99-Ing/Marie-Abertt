import {z} from 'zod';

export const nodeTypeSchema=z.enum(['groupe','etablissement','campus','departement','filiere','niveau','classe','autre']);
export const orgNodeSchema=z.object({
 id:z.string().min(1),parentId:z.string().nullable(),type:nodeTypeSchema,name:z.string().trim().min(2),
 code:z.string().trim().min(2),city:z.string().optional(),description:z.string().optional(),archived:z.boolean().optional(),
 inheritance:z.enum(['herite','personnalise','verrouille']).optional()
});
export const workspaceImportSchema=z.object({
 nodes:z.array(orgNodeSchema),teachers:z.array(z.object({id:z.string(),name:z.string(),email:z.string(),subjectIds:z.array(z.string()),available:z.array(z.number()),preferred:z.array(z.number()),maxHours:z.number()})),
 subjects:z.array(z.object({id:z.string(),name:z.string(),hours:z.number(),teacherId:z.string(),groupId:z.string(),roomType:z.string()})),
 rooms:z.array(z.object({id:z.string(),name:z.string(),capacity:z.number(),type:z.string(),campusId:z.string()})),
 sessions:z.array(z.object({id:z.string(),subjectId:z.string(),teacherId:z.string(),groupId:z.string(),roomId:z.string(),day:z.number(),slot:z.number(),locked:z.boolean()})).optional()
}).passthrough();

export type WorkspaceImport=z.infer<typeof workspaceImportSchema>;
