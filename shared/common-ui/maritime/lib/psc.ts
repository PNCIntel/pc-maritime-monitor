import {read,Row} from './data';
export type PscData={detentions:Row[];inspections:Row[];error?:string};
function usablePort(value:unknown):string{
 const valueText=String(value??'').trim();
 return /^(unknown|not recorded|n\/a|none|null|-|unspecified)$/i.test(valueText)?'':valueText;
}
async function attachVerifiedPorts(kind:'detention'|'inspection',rows:Row[],idField:string):Promise<void>{
 const ids=[...new Set(rows.map(row=>String(row[idField]??'')).filter(Boolean))];
 if(!ids.length)return;
 const evidence:Row[]=[];
 // Chunk IN predicates rather than issuing one query per PSC record.
 for(let start=0;start<ids.length;start+=35){
  const group=ids.slice(start,start+35);
  try{
   evidence.push(...await read('pc_psc_port_evidence',new URLSearchParams({
    select:'psc_record_id,port_name,source_url,match_basis,status',
    record_kind:'eq.'+kind,status:'eq.verified',
    psc_record_id:'in.('+group.map(id=>'"'+id.replace(/[^\w.-]/g,'')+'"').join(',')+')',
    limit:'500'
   })));
  }catch{return} // Older installations still render their original PSC data.
 }
 const byId=new Map<string,Row[]>();
 for(const item of evidence){
  const key=String(item.psc_record_id??'');
  byId.set(key,[...(byId.get(key)||[]),item]);
 }
 for(const row of rows){
  if(usablePort(row.port_name_reported))continue;
  const matches=byId.get(String(row[idField]))||[];
  const unique=new Map(matches.filter(item=>usablePort(item.port_name)).map(item=>[usablePort(item.port_name).toUpperCase(),item]));
  // Disputed or inconsistent source evidence must remain unresolved.
  if(unique.size!==1)continue;
  const selected=[...unique.values()][0];
  row.port_name_reported=usablePort(selected.port_name);
  row.port_reconciliation_source=selected.source_url;
 }
}
export async function vesselPscHistory(vesselId:string):Promise<PscData>{
 const output:PscData={detentions:[],inspections:[]};
 try{
  output.detentions=await read('pc_psc_detentions',new URLSearchParams({select:'psc_detention_id,psc_authority_id,detained_on,released_on,port_name_reported,vessel_name_reported,imo_reported,flag_reported,reported_status,evidence_status,source_id,notes',mobile_asset_id:'eq.'+vesselId,order:'detained_on.desc',limit:'200'}));
 }catch(e){output.error='PSC detention read failed: '+(e instanceof Error?e.message:'unknown error')+'. No clear compliance conclusion can be made.'}
 try{
  output.inspections=await read('pc_psc_inspections',new URLSearchParams({select:'psc_inspection_id,psc_authority_id,inspection_date,port_name_reported,inspection_result,deficiency_count_reported,recognized_organization_reported,ism_company_reported,evidence_status,source_id,source_url',mobile_asset_id:'eq.'+vesselId,order:'inspection_date.desc',limit:'200'}));
 }catch(e){output.error=(output.error?output.error+' ':'')+'PSC inspection read failed: '+(e instanceof Error?e.message:'unknown error')+'.'}
 await Promise.all([
  attachVerifiedPorts('detention',output.detentions,'psc_detention_id'),
  attachVerifiedPorts('inspection',output.inspections,'psc_inspection_id')
 ]);
 return output;
}
