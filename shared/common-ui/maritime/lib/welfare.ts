import {read,Row} from './data';

export type WelfareHistory={cases:Row[];statuses:Row[];actions:Row[];nationalities:Row[];warnings:string[];error?:string};
/** Existing ILO case graph; only explicitly linked canonical vessels, no name matching. */
export async function vesselWelfareHistory(vesselId:string):Promise<WelfareHistory>{
 const out:WelfareHistory={cases:[],statuses:[],actions:[],nationalities:[],warnings:[]};
 try{
  const links=await read('pc_crew_welfare_vessel_links',new URLSearchParams({
   select:'case_id,relation_type,evidence_url,verified_on',
   canonical_vessel_id:'eq.'+vesselId,relation_type:'eq.subject_vessel',limit:'500'
  }));
  // Restrict the client dossier to documented public case sources; never expose
  // unpublished crew details or unverified name-based associations.
  const sourceById=new Map(links.map(x=>[String(x.case_id),String(x.evidence_url||'')]));
  const ids=[...new Set([...sourceById.keys()].filter(Boolean))];
  for(let i=0;i<ids.length;i+=30){
   const cases=await read('pc_crew_welfare_cases',new URLSearchParams({
    select:'case_id,source_case_id,case_type,source_system,ship_name_as_reported,imo_as_reported,flag_as_reported,vessel_type_as_reported,abandonment_date,notification_date,last_activity_date,port_of_abandonment,reported_crew_count,insurer_as_reported,reporting_organisation_as_reported,initial_source_url',
    case_id:'in.('+ids.slice(i,i+30).map(x=>'"'+x.replaceAll('"','')+'"').join(',')+')',
    limit:'100'
   }));
   out.cases.push(...cases.map(c=>({...c,initial_source_url:c.initial_source_url||sourceById.get(String(c.case_id))||null})));
   for(const [table,field] of [['pc_crew_welfare_actions','actions'],['pc_crew_welfare_nationalities','nationalities']] as const){
    try{const rows=await read(table,new URLSearchParams({select:'*',case_id:'in.('+ids.slice(i,i+30).map(x=>'"'+x.replaceAll('"','')+'"').join(',')+')',limit:'1000'}));out[field].push(...rows)}catch(e){out.warnings.push(table+': '+(e instanceof Error?e.message:'query unavailable'));}
   }
   try{
    const statuses=await read('pc_crew_welfare_status_history',new URLSearchParams({
     select:'case_id,status_as_of,case_status,payment_status_as_reported,repatriation_status_as_reported,latest_action_as_reported,source_url',
     case_id:'in.('+ids.slice(i,i+30).map(x=>'"'+x.replaceAll('"','')+'"').join(',')+')',
     order:'status_as_of.desc',limit:'300'
    }));
    out.statuses.push(...statuses.filter(x=>out.cases.some(c=>c.case_id===x.case_id)));
   }catch(e){out.warnings.push('pc_crew_welfare_status_history: '+(e instanceof Error?e.message:'query unavailable'));}
  }
 }catch(e){out.error='ILO/welfare links unavailable: '+(e instanceof Error?e.message:'unknown error');}
 return out;
}
