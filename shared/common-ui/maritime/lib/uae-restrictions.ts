import {read,Row} from './data';
export type UAEPortRestriction={roster:Row;instrument:Row};
export async function vesselUaeRestrictionHistory(vesselId:string):Promise<{entries:UAEPortRestriction[];error?:string}>{
 try{
  const rows=await read('pc_port_restriction_vessel_roster',new URLSearchParams({select:'instrument_id,source_row,name_reported,flag_reported,imo_reported,identity_match_status',mobile_asset_id:'eq.'+vesselId,identity_match_status:'eq.matched_exact_imo',limit:'100'}));
  if(!rows.length)return {entries:[]};
  const ids=[...new Set(rows.map(r=>String(r.instrument_id)))];
  const instruments=await read('pc_port_restriction_instruments',new URLSearchParams({select:'instrument_id,circular_number,issued_on,effective_from,effective_to,action_type,scope_description,source_url,source_verification',instrument_id:'in.('+ids.map(id=>'"'+id.replace(/"/g,'')+'"').join(',')+')',limit:'20'}));
  const imap=new Map(instruments.map(i=>[String(i.instrument_id),i]));
  return {entries:rows.flatMap(roster=>{const instrument=imap.get(String(roster.instrument_id));return instrument?[{roster,instrument}]:[]})};
 }catch{return {entries:[],error:'Historical UAE port-restriction data is not accessible; absence is not clearance.'}}
}
