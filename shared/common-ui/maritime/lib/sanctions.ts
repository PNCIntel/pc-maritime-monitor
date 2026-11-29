import {read,Row} from './data';
export type SanctionItem={link:Row;designation:Row;authority:Row|null;programme:Row|null;measures:Row[]};
export type SanctionsResult={items:SanctionItem[];error?:string;detailWarning?:string};
const validUuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
async function optionalRead(table:string,params:URLSearchParams):Promise<Row[]|null>{try{return await read(table,params)}catch{return null}}
export async function subjectSanctions(kind:'vessel'|'company',id:string):Promise<SanctionsResult>{
 const type=kind==='vessel'?'mobile_asset':'entity';
 try{
  const links=await read('pc_sanctions_links',new URLSearchParams({select:'sanctions_designation_id,linked_id,linked_type,is_direct_designation,relationship_type,match_method,match_confidence,review_status',linked_type:'eq.'+type,linked_id:'eq.'+id,limit:'300'}));
  const ids=[...new Set(links.map(l=>String(l.sanctions_designation_id||'')).filter(validUuid))];
  if(!ids.length)return {items:[]};
  const designations:Row[]=[];
  let detailWarning=false;
  for(let i=0;i<ids.length;i+=40){
   const q=new URLSearchParams({select:'sanctions_designation_id,sanctions_authority_id,sanctions_programme_id,primary_name,listed_entity_type,designation_date,last_updated_date,delisted_date,status,source_url,source_list,source_external_id,source_id,remarks,raw_record,metadata',sanctions_designation_id:'in.('+ids.slice(i,i+40).join(',')+')',limit:'40'});
   const result=await optionalRead('pc_sanctions_designations',q);
   if(!result)throw Error('Designations unavailable');
   designations.push(...result);
  }
  const authoritiesIds=[...new Set(designations.map(x=>String(x.sanctions_authority_id||'')).filter(validUuid))];
  const programmeIds=[...new Set(designations.map(x=>String(x.sanctions_programme_id||'')).filter(validUuid))];
  const authorities=authoritiesIds.length?await optionalRead('pc_sanctions_authorities',new URLSearchParams({select:'sanctions_authority_id,authority_code,authority_name,official_url',sanctions_authority_id:'in.('+authoritiesIds.join(',')+')',limit:'100'})): [];
  const programmes=programmeIds.length?await optionalRead('pc_sanctions_programmes',new URLSearchParams({select:'sanctions_programme_id,programme_code,programme_name,regime_name,legal_basis,official_url',sanctions_programme_id:'in.('+programmeIds.join(',')+')',limit:'100'})): [];
  const measures=await optionalRead('pc_sanctions_measures',new URLSearchParams({select:'sanctions_designation_id,measure_type,scope_text,effective_from,effective_to,legal_basis,source_url',sanctions_designation_id:'in.('+ids.join(',')+')',limit:'300'}));
  if(authorities===null||programmes===null||measures===null)detailWarning=true;
  const aMap=new Map((authorities||[]).map(r=>[String(r.sanctions_authority_id),r]));
  const pMap=new Map((programmes||[]).map(r=>[String(r.sanctions_programme_id),r]));
  const dMap=new Map(designations.map(r=>[String(r.sanctions_designation_id),r]));
  return {items:links.flatMap(link=>{const d=dMap.get(String(link.sanctions_designation_id));return d?[{link,designation:d,authority:aMap.get(String(d.sanctions_authority_id))||null,programme:pMap.get(String(d.sanctions_programme_id))||null,measures:(measures||[]).filter(m=>m.sanctions_designation_id===d.sanctions_designation_id)}]:[]}),...(detailWarning?{detailWarning:'Some legal programmes or measures are not available under your account permissions.'}:{})};
 }catch{return {items:[],error:'Sanctions data is unavailable for this profile under current access. This is not a clear screening result.'}}
}
export async function vesselSanctions(id:string){return subjectSanctions('vessel',id)}
