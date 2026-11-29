import type {SanctionItem} from './sanctions';
type Raw=Record<string,unknown>;
const object=(v:unknown):Raw=>v&&typeof v==='object'&&!Array.isArray(v)?v as Raw:{};
const str=(v:unknown)=>typeof v==='string'?v.trim():'';
const rawArray=(v:unknown):Raw[]=>Array.isArray(v)?v.map(object):[];
export function authorityDetails(item:SanctionItem){
 const d=item.designation,r=object(d.raw_record);
 const programs=[...(Array.isArray(r.programmes)?r.programmes:[])].map(str).filter(Boolean);
 const programme=str(item.programme?.programme_name)||str(item.programme?.programme_code)||programs.join(', ');
 const features=rawArray(r.features).map(f=>({type:str(f.type),value:str(f.value)})).filter(f=>f.type&&f.value);
 const documents=rawArray(r.identity_documents).map(f=>({type:str(f.type),number:str(f.number)})).filter(f=>f.type&&f.number);
 const names=(Array.isArray(r.names)?r.names:[]).map(str).filter(Boolean);
 const sourceDate=str(r.list_date);
 const date=str(d.designation_date);
 const publishedText=str(d.remarks);
 return {programme,features,documents,names,sourceDate,date,remarks:publishedText,legalBasis:str(item.programme?.legal_basis),status:str(d.status),authority:str(item.authority?.authority_name)||str(item.authority?.authority_code),measures:item.measures};
}
