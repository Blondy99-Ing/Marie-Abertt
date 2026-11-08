import type {OrgNode} from './store';

export function nodePath(nodes:OrgNode[],id:string){
 const path:OrgNode[]=[];let current=nodes.find(n=>n.id===id);const seen=new Set<string>();
 while(current&&!seen.has(current.id)){seen.add(current.id);path.unshift(current);current=current.parentId?nodes.find(n=>n.id===current!.parentId):undefined}
 return path;
}
export function descendantIds(nodes:OrgNode[],id:string){const ids:string[]=[];const queue=[id];while(queue.length){const parent=queue.shift()!;for(const child of nodes.filter(n=>n.parentId===parent)){ids.push(child.id);queue.push(child.id)}}return ids}
export function validateNodePlacement(nodes:OrgNode[],candidate:Pick<OrgNode,'id'|'parentId'|'code'>):string|null{
 if(candidate.parentId&&!nodes.some(n=>n.id===candidate.parentId))return 'Le parent sélectionné n’existe pas.';
 if(candidate.parentId===candidate.id||descendantIds(nodes,candidate.id).includes(candidate.parentId||''))return 'Déplacement impossible : un cycle serait créé.';
 const duplicate=nodes.some(n=>n.id!==candidate.id&&n.parentId===candidate.parentId&&n.code.trim().toLowerCase()===candidate.code.trim().toLowerCase());
 if(duplicate)return 'Ce code existe déjà au même niveau.';
 return null;
}
