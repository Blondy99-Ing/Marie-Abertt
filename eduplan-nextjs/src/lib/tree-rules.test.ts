import {describe,expect,it} from 'vitest';
import type {OrgNode} from './store';
import {descendantIds,nodePath,validateNodePlacement} from './tree-rules';

const nodes:OrgNode[]=[
 {id:'root',parentId:null,type:'groupe',name:'Réseau',code:'ROOT'},
 {id:'a',parentId:'root',type:'autre',name:'Sous-groupe A',code:'A'},
 {id:'b',parentId:'a',type:'autre',name:'Sous-groupe B',code:'B'},
 {id:'c',parentId:'b',type:'classe',name:'Classe profonde',code:'C'}
];

describe('règles de l’arbre académique',()=>{
 it('supporte une profondeur arbitraire',()=>expect(nodePath(nodes,'c').map(n=>n.id)).toEqual(['root','a','b','c']));
 it('énumère les descendants récursivement',()=>expect(descendantIds(nodes,'a')).toEqual(['b','c']));
 it('refuse le déplacement sous un descendant',()=>expect(validateNodePlacement(nodes,{id:'a',parentId:'c',code:'A'})).toMatch(/cycle/));
 it('refuse un parent inexistant',()=>expect(validateNodePlacement(nodes,{id:'c',parentId:'missing',code:'C'})).toMatch(/existe pas/));
 it('refuse les codes dupliqués au même niveau',()=>expect(validateNodePlacement([...nodes,{id:'d',parentId:'a',type:'autre',name:'Doublon',code:'D'}],{id:'x',parentId:'a',code:'D'})).toMatch(/même niveau/));
});
