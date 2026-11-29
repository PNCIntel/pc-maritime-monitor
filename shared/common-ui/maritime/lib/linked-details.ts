import {read,Row,Kind} from './data';

export type LinkedDetails={
 locations:Row[];updates:Row[];evidence:Row[];reportedConsequences:Row[];impacts:Row[];roles:Row[];
 compliance:Row[];restrictions:Row[];errors:string[];
};
const empty=():LinkedDetails=>({locations:[],updates:[],evidence:[],reportedConsequences:[],impacts:[],roles:[],compliance:[],restrictions:[],errors:[]});
export async function linkedDetails(kind:Kind,id:string):Promise<LinkedDetails>{
 const result=empty();
 async function load(key:keyof Omit<LinkedDetails,'errors'>,table:string,params:URLSearchParams){
  try{result[key]=await read(table,params)}catch(e){result.errors.push(table+': '+(e instanceof Error?e.message:'unavailable'))}
 }
 if(kind==='event'){
  await Promise.all([
   load('locations','pc_event_locations',new URLSearchParams({select:'event_location_id,location_name,country,latitude,longitude,accuracy,notes',event_id:'eq.'+id,limit:'50'})),
   load('updates','pc_event_updates',new URLSearchParams({select:'event_update_id,update_type,occurred_at,reported_at,published_at,summary,review_status',event_id:'eq.'+id,order:'occurred_at.asc.nullslast',limit:'200'})),
   load('evidence','pc_event_evidence',new URLSearchParams({select:'evidence_id,claim,original_url,verification_status,observed_at,published_at,document_title,observation_type,precision_note',event_id:'eq.'+id,order:'evidence_id.asc',limit:'500'})),
   load('reportedConsequences','pc_event_reported_consequences',new URLSearchParams({select:'*',event_id:'eq.'+id,limit:'500'})),
   load('impacts','pc_event_impacts',new URLSearchParams({select:'*',event_id:'eq.'+id,limit:'500'}))
  ]);
 }
 if(kind==='vessel'){
  await Promise.all([
   load('roles','pc_company_asset_roles',new URLSearchParams({select:'company_asset_role_id,entity_id,asset_role,precise_role,role_status,valid_from,valid_to,as_of,evidence_url',mobile_asset_id:'eq.'+id,limit:'200'})),
   load('compliance','pc_security_compliance',new URLSearchParams({select:'security_record_id,record_type,regime,event_date,status,related_target,confidence,notes,metadata',target_id:'eq.'+id,limit:'100'}))
  ]);
  try{
   const links=await read('pc_trade_restriction_links',new URLSearchParams({select:'trade_restriction_id,relationship_type',linked_id:'eq.'+id,limit:'100'}));
   const ids=[...new Set(links.map(x=>String(x.trade_restriction_id||'')).filter(Boolean))];
   for(let i=0;i<ids.length;i+=30){
    const batch=ids.slice(i,i+30);
    result.restrictions.push(...await read('pc_trade_restrictions',new URLSearchParams({
     select:'trade_restriction_id,title,restriction_type,description,jurisdiction,effective_from,effective_to,status,legal_basis,source_url',
     trade_restriction_id:'in.('+batch.map(x=>'"'+x.replaceAll('"','')+'"').join(',')+')',limit:'30'
    })));
   }
  }catch(e){result.errors.push('Trade restrictions: '+(e instanceof Error?e.message:'unavailable'))}
 }
 return result;
}
