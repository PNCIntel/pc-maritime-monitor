import {cookies} from 'next/headers';
import {accessCookie} from './supabase-server';
import 'server-only';
export type Kind='vessel'|'company'|'port'|'event';
export type Row=Record<string,unknown>;
const models:{[K in Kind]:{table:string;id:string;fields:string[]}}={
 vessel:{table:'pc_mobile_assets',id:'mobile_asset_id',fields:['name','imo']},
 company:{table:'pc_entities',id:'entity_id',fields:['name']},
 port:{table:'pc_assets',id:'asset_id',fields:['name']},
 event:{table:'pc_events',id:'event_id',fields:['title']}
};
const base=process.env.SUPABASE_URL?.replace(/\/$/,'');
const key=process.env.SUPABASE_ANON_KEY;
export const connected=()=>Boolean(base&&key);
const safe=(s:string)=>s.trim().replace(/[(),*%]/g,' ').slice(0,90);
export async function read(table:string,params:URLSearchParams):Promise<Row[]>{
 if(!base||!key)throw Error('Supabase configuration missing');
 const token=(await cookies()).get(accessCookie)?.value;
 if(!token)throw Error('Sign in required');
 const response=await fetch(base+'/rest/v1/'+table+'?'+params.toString(),{headers:{apikey:key,Authorization:'Bearer '+token},cache:'no-store'});
 if(!response.ok)throw Error('Data access unavailable for '+table+' ('+response.status+')');
 const result:unknown=await response.json();if(!Array.isArray(result))throw Error('Unexpected data response');
 return result as Row[];
}
export async function search(q:string){
 const value=safe(q);if(value.length<2)return {results:[],unavailable:[] as string[]};
 const lookup=await Promise.all((Object.keys(models) as Kind[]).map(async kind=>{
  const model=models[kind];
  const queries=await Promise.allSettled(model.fields.map(field=>
   read(model.table,new URLSearchParams({select:'*',[field]:'ilike.*'+value+'*',limit:'30'}))
  ));
  const unique=new Map<string,Row>();
  let succeeded=0;
  for(const outcome of queries){
   if(outcome.status!=='fulfilled')continue;
   succeeded++;
   for(const row of outcome.value){
    const id=String(row[model.id]??'');
    if(id)unique.set(id,row);
   }
  }
  // Search can find multiple canonical IDs for the same IMO. Present one result,
  // preferring an IMO-bearing canonical record, without merging database identities.
  const found=[...unique.values()];
  if(kind==='vessel'){
   const byImo=new Map<string,Row>();
   const withoutImo:Row[]=[];
   for(const item of found){
    const imo=String(item.imo??'').trim();
    if(!/^\d{7}$/.test(imo)){withoutImo.push(item);continue}
    const previous=byImo.get(imo);
    const quality=(r:Row)=>
      (String(r.mobile_asset_id||'').startsWith('VES_IMO_')?8:0)+
      (String(r.mobile_asset_id||'').startsWith('PC_VESSEL_IMO_')?6:0)+
      (r.imo?4:0)+(r.flag?1:0)+(r.subtype?1:0)+(r.year_built?1:0);
    if(!previous||quality(item)>quality(previous))byImo.set(imo,item);
   }
   return {kind,unavailable:succeeded===0,rows:[...byImo.values(),...withoutImo]};
  }
  return {kind,unavailable:succeeded===0,rows:found};
 }));
 // Discovery-source event records explicitly mapped to a canonical primary
 // occurrence are not independent incidents in search results. Preserve their
 // source dossiers by direct link but prefer the primary event search card.
 const results=lookup.flatMap(entry=>entry.rows.filter(row=>{
  if(entry.kind==='company')return String(row.record_status||'').toLowerCase()!=='duplicate';
  if(entry.kind!=='event')return true;
  const metadata=row.metadata&&typeof row.metadata==='object'&&!Array.isArray(row.metadata)
   ?row.metadata as Row:{};
  return !String(metadata.same_occurrence_as||metadata.canonical_primary_incident_id||'').trim();
 }).map(row=>({kind:entry.kind,row})));
 const unavailable=lookup.filter(entry=>entry.unavailable).map(entry=>entry.kind);
 return {results,unavailable};
}

export function idOf(kind:Kind,r:Row){return String(r[models[kind].id]??'')}
export function display(kind:Kind,r:Row){return String(r.name??r.title??r.event_name??r.imo??idOf(kind,r))}
export async function fetchOne(kind:Kind,id:string){if(!/^[\w.-]{1,180}$/.test(id))return null;const model=models[kind];const rows=await read(model.table,new URLSearchParams({select:'*',[model.id]:'eq.'+id,limit:'1'}));return rows[0]??null}
export async function links(kind:Kind,id:string,row:Row){
 const checks:{name:string;table:string;field:string;value:string}[]=[];
 if(kind==='vessel'){
  checks.push({name:'Canonical event links',table:'pc_event_links',field:'linked_id',value:id});
  checks.push({name:'Direct vessel event relationships',table:'pc_relationships',field:'target_id',value:id});
  if(row.imo)checks.push({name:'Official sanctions ingestion evidence (not designation)',table:'pc_sanctions_official_stage',field:'imo',value:String(row.imo)});
 }
 if(kind==='event')checks.push({name:'Linked entities and assets',table:'pc_event_links',field:'event_id',value:id});
 if(kind==='port')checks.push({name:'Events affecting infrastructure',table:'pc_event_asset_links',field:'asset_id',value:id});
 return Promise.all(checks.map(async x=>{try{return {name:x.name,rows:await read(x.table,new URLSearchParams({select:'*',[x.field]:'eq.'+x.value,limit:'50'})),available:true}}catch{return {name:x.name,rows:[] as Row[],available:false}}}));
}

export async function vesselCompanies(id:string){
 const status:{available:boolean;relationships:Row[];companies:Row[];error?:string}={available:false,relationships:[],companies:[]};
 // Company roles are canonical in pc_company_asset_roles, NOT only pc_relationships.
 // Preserve the older generic relationship graph for additional corporate relationships.
 const [rolesResult,genericResult]=await Promise.allSettled([
  read('pc_company_asset_roles',new URLSearchParams({select:'*',mobile_asset_id:'eq.'+id,limit:'300'})),
  Promise.all([
   read('pc_relationships',new URLSearchParams({select:'*',target_type:'eq.mobile_asset',target_id:'eq.'+id,limit:'150'})),
   read('pc_relationships',new URLSearchParams({select:'*',source_type:'eq.mobile_asset',source_id:'eq.'+id,limit:'150'}))
  ])
 ]);
 const canonical=rolesResult.status==='fulfilled'?rolesResult.value:[];
 const generic=genericResult.status==='fulfilled'?genericResult.value.flat():[];
 if(rolesResult.status==='rejected'&&genericResult.status==='rejected'){
  status.error='Vessel-company relationships unavailable under current permissions or schema';
  return status;
 }
 status.available=true;
 if(rolesResult.status==='rejected')status.error='Verified company roles could not be retrieved; displayed relationships may be incomplete';
 const rows=canonical.filter(r=>!['rejected','superseded','deleted'].includes(String(r.role_status||'').toLowerCase())).map(r=>({
  ...r,relationship_id:r.company_asset_role_id,source_type:'entity',source_id:r.entity_id,
  target_type:'mobile_asset',target_id:id,relationship_type:r.precise_role||(r.metadata&&typeof r.metadata==='object'&&!Array.isArray(r.metadata)?(r.metadata as Row).precise_role:null)||r.asset_role,
  record_status:r.role_status,start_date:r.valid_from,end_date:r.valid_to,
  evidence_source_id:r.source_id,evidence_url:r.evidence_url||(r.metadata&&typeof r.metadata==='object'&&!Array.isArray(r.metadata)?(r.metadata as Row).source_url:null),
 }));
 status.relationships=[...rows,...generic.filter(r=>!['rejected','superseded','deleted'].includes(String(r.record_status||'').toLowerCase()))];
 const ids=[...new Set(status.relationships.flatMap(r=>[r.source_type==='entity'?r.source_id:null,r.target_type==='entity'?r.target_id:null]).filter(Boolean).map(String))];
 // Resolve company labels in bounded IN batches, not one HTTP call per relationship.
 for(let offset=0;offset<ids.length&&offset<100;offset+=50){
  const batch=ids.slice(offset,offset+50);
  try{
   const results=await read('pc_entities',new URLSearchParams({
    select:'entity_id,name,hq_country,entity_type,subtype',
    entity_id:'in.('+batch.map(x=>'"'+x.replaceAll('"','')+'"').join(',')+')',
    limit:'100'
   }));
   status.companies.push(...results);
  }catch{status.error='Some company profiles could not be retrieved'}
 }
 return status;
}

export async function companyNetwork(companyId:string){
 const out:{vessels:Array<{vessel:Row;role:Row}>;companies:Array<{company:Row;role:Row}>;error?:string}={vessels:[],companies:[]};
 try{
  const [incoming,outgoing]=await Promise.all([
   read('pc_relationships',new URLSearchParams({select:'*',target_type:'eq.entity',target_id:'eq.'+companyId,limit:'300'})),
   read('pc_relationships',new URLSearchParams({select:'*',source_type:'eq.entity',source_id:'eq.'+companyId,limit:'300'}))
  ]);
  const roles=[...incoming,...outgoing].filter(r=>!['rejected','superseded','deleted'].includes(String(r.record_status||'').toLowerCase()));
  // Canonical vessel-company roles must be traversable from the company dossier too.
  // Generic pc_relationships alone misses registered owner / ISM / manager links.
  try {
   const canonical=await read('pc_company_asset_roles',new URLSearchParams({
    select:'company_asset_role_id,entity_id,mobile_asset_id,asset_role,precise_role,role_status,valid_from,valid_to,as_of',
    entity_id:'eq.'+companyId,limit:'300'
   }));
   const active=canonical.filter(r=>r.mobile_asset_id&&!['rejected','superseded','deleted'].includes(String(r.role_status||'').toLowerCase()));
   const ids=[...new Set(active.map(r=>String(r.mobile_asset_id)))];
   for(let offset=0;offset<ids.length;offset+=50){
    const batch=ids.slice(offset,offset+50);
    const vessels=await read('pc_mobile_assets',new URLSearchParams({
     select:'mobile_asset_id,name,imo,flag,subtype',
     mobile_asset_id:'in.('+batch.map(x=>'"'+x.replaceAll('"','')+'"').join(',')+')',limit:'50'
    }));
    const byId=new Map(vessels.map(v=>[String(v.mobile_asset_id),v]));
    for(const role of active.filter(r=>batch.includes(String(r.mobile_asset_id)))){
     const vessel=byId.get(String(role.mobile_asset_id));
     if(vessel)out.vessels.push({vessel,role:{...role,relationship_id:role.company_asset_role_id,relationship_type:role.precise_role||role.asset_role,start_date:role.valid_from,end_date:role.valid_to}});
    }
   }
  }catch{out.error='Some documented fleet relationships could not be loaded'}
  // Fallback to canonical manager reference for vessels whose company-role rows
  // are absent or inaccessible. Avoid promoting a manager pointer to equity ownership.
  try{
   for(let offset=0;offset<2000;offset+=500){
    const managed=await read('pc_mobile_assets',new URLSearchParams({
     select:'mobile_asset_id,name,imo,flag,subtype',
     manager_entity_id:'eq.'+companyId,order:'mobile_asset_id.asc',limit:'500',offset:String(offset)
    }));
    const present=new Set(out.vessels.map(x=>String(x.vessel.mobile_asset_id)));
    for(const vessel of managed){
     if(present.has(String(vessel.mobile_asset_id)))continue;
     out.vessels.push({vessel,role:{
      relationship_id:'manager_entity_reference_'+String(vessel.mobile_asset_id),
      relationship_type:'manager_entity_reference',
      role_status:'recorded',
      record_status:'recorded',
      evidence_source_id:null
     }});
    }
    if(managed.length<500)break;
   }
  }catch{out.error=out.error||'Some canonical vessel manager references could not be loaded'}
  const references=roles.map(role=>{
   const side=role.source_type==='entity'&&String(role.source_id)===companyId?'target':'source';
   return {role,otherType:String(role[side+'_type']||''),otherId:String(role[side+'_id']||'')};
  }).filter(r=>r.otherId&&(r.otherType==='mobile_asset'||r.otherType==='entity'));
  const batchFetch=async (table:string,field:string,select:string,ids:string[])=>{
   const result=new Map<string,Row>();
   await Promise.all(Array.from({length:Math.ceil(ids.length/50)},(_,i)=>ids.slice(i*50,(i+1)*50)).map(async batch=>{
    try{
     const rows=await read(table,new URLSearchParams({
      select,[field]:'in.('+batch.map(id=>'"'+id.replaceAll('"','')+'"').join(',')+')',limit:String(batch.length)
     }));
     for(const row of rows)result.set(String(row[field]),row);
    }catch{out.error='Some connected identities are inaccessible'}
   }));
   return result;
  };
  // Verified corporate graph edges are shared with Trade; resolve both directions.
  // Retain generic pc_relationships for operational and asset connections.
  try{
   const columns='edge_id,source_entity_id,source_name,target_entity_id,target_name,relationship_type,ownership_percent,valid_from,valid_to,confidence,source_url';
   const [from,to]=await Promise.all([
    read('pc_vw_corporate_graph_edges',new URLSearchParams({select:columns,source_entity_id:'eq.'+companyId,limit:'500'})),
    read('pc_vw_corporate_graph_edges',new URLSearchParams({select:columns,target_entity_id:'eq.'+companyId,limit:'500'}))
   ]);
   const seen=new Set(references.filter(r=>r.otherType==='entity').map(r=>r.otherId+'|'+String(r.role.relationship_type||'').toLowerCase()));
   for(const edge of new Map([...from,...to].map(x=>[String(x.edge_id),x])).values()){
    const outgoing=String(edge.source_entity_id)===companyId;
    const otherId=String(outgoing?edge.target_entity_id:edge.source_entity_id);
    const label=String(outgoing?edge.target_name:edge.source_name||otherId);
    const relationship=String(edge.relationship_type||'corporate_relationship');
    if(!otherId||otherId===companyId||seen.has(otherId+'|'+relationship.toLowerCase()))continue;
    seen.add(otherId+'|'+relationship.toLowerCase());
    out.companies.push({
     company:{entity_id:otherId,name:label},
     role:{relationship_id:edge.edge_id,relationship_type:relationship,valid_from:edge.valid_from,
       valid_to:edge.valid_to,confidence:edge.confidence,source_url:edge.source_url,
       ownership_percent:edge.ownership_percent,record_status:'verified_corporate_edge'}
    });
   }
  }catch{out.error=out.error||'Verified corporate edges are not accessible under current permissions'}
  const vesselIds=[...new Set(references.filter(r=>r.otherType==='mobile_asset').map(r=>r.otherId))];
  const companyIds=[...new Set(references.filter(r=>r.otherType==='entity').map(r=>r.otherId))];
  const [vessels,companies]=await Promise.all([
   batchFetch('pc_mobile_assets','mobile_asset_id','mobile_asset_id,name,imo,flag,subtype',vesselIds),
   batchFetch('pc_entities','entity_id','entity_id,name,hq_country',companyIds)
  ]);
  for(const ref of references){
   if(ref.otherType==='mobile_asset'){const vessel=vessels.get(ref.otherId);if(vessel&&!out.vessels.some(x=>String(x.vessel.mobile_asset_id)===String(vessel.mobile_asset_id)&&String(x.role.relationship_type)===String(ref.role.relationship_type)))out.vessels.push({vessel,role:ref.role})}
   else {const company=companies.get(ref.otherId);if(company)out.companies.push({company,role:ref.role})}
  }
 }catch{out.error='Company network relationships unavailable under current permissions'}
 return out;
}
