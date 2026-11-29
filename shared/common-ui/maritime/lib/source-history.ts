import {read,Row} from './data';

export type ObservationResult={items:Row[];error?:string};
export async function vesselSourceHistory(vesselId:string):Promise<ObservationResult>{
 try{
  const items=await read('pc_vessel_source_observations',new URLSearchParams({
   select:'observation_id,imo_reported,observation_kind,value_reported,observed_on,reported_source,source_row,source_authority,evidence_status,identity_link_status,source_context',
   mobile_asset_id:'eq.'+vesselId,order:'observed_on.asc.nullslast',limit:'2000'
  }));
  return {items};
 }catch(e){
  return {items:[],error:'Source observation history unavailable: '+(e instanceof Error?e.message:'unknown error')};
 }
}
