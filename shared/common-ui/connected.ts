export type Row=Record<string,unknown>;
export type Read=(table:string,params:URLSearchParams)=>Promise<Row[]>;
export type Section={title:string;rows:Row[];unavailable:boolean};
const valid=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,180}$/.test(v);
export async function connectedDossier(read:Read,kind:string,id:string){
 if(!valid(id))throw Error('Invalid reference');
 const sections:Section[]=[];const eq='eq.'+id;
 async function load(title:string,table:string,fields:string,filter:Record<string,string>){try{const rows=await read(table,new URLSearchParams({select:fields,limit:'100',...filter}));return {title,rows,unavailable:false}}catch{return {title,rows:[],unavailable:true}}}
 const asset=kind==='asset'||kind==='port',company=kind==='company'||kind==='entity',vessel=kind==='vessel',event=kind==='event';
 const tasks:Promise<Section>[]=[];
 if(asset){tasks.push(load('Energy specifications','pc_energy_assets','energy_asset_type,capacity_value,capacity_unit,discovery_year,first_production_date,commissioned_date,operational_status',{asset_id:eq}),load('Production capacity','pc_commodity_capacity','capacity_type,capacity_value,capacity_unit,basis',{asset_id:eq}),load('Production history','pc_commodity_production','observation_type,quantity,unit,effective_date,period_start,period_end',{asset_id:eq}),load('Resource estimates','pc_resource_estimates','classification,quantity,unit,reporting_standard,effective_date',{asset_id:eq}),load('Financial intelligence','pc_financial_records','period_or_date,record_type,metric_or_project,value,unit,currency,spend_type,status',{asset_id:eq}));}
 const roles=asset||company||vessel?await load('Company roles','pc_company_asset_roles','entity_id,asset_id,mobile_asset_id,asset_role,precise_role,role_status,valid_from,valid_to', {[asset?'asset_id':company?'entity_id':'mobile_asset_id']:eq}):null;
 const contractLinks=asset||vessel?await load('Contract connections','pc_contract_links','contract_id,relationship_type',{linked_id:eq,linked_type:'eq.'+(asset?'asset':'mobile_asset')}):null;
 const projectLinks=asset?await load('Project connections','pc_project_asset_links','project_id,relationship_type,record_status',{asset_id:eq,record_status:'in.(approved,active,verified)'}):null;
 const type=asset?'asset':company?'entity':vessel?'mobile_asset':kind;
 const [directEvents,genericEvents,edges,graph,relations,locations,entityEvents]=await Promise.all([
 asset?load('Asset developments','pc_event_asset_links','event_id,relation_type',{asset_id:eq}):Promise.resolve(null),
 event?Promise.resolve(null):load('Developments','pc_event_links','event_id,relationship',{linked_id:eq,linked_type:'eq.'+type}),
 event?Promise.resolve(null):load('Network','pc_relationships','source_type,source_id,target_type,target_id,relationship_type,valid_from,valid_to,ownership_percent,record_status',{or:'(and(source_type.eq.'+type+',source_id.eq.'+id+'),and(target_type.eq.'+type+',target_id.eq.'+id+'))',record_status:'in.(active,approved,verified)'}),
 company?load('Corporate network','pc_vw_corporate_graph_edges','source_entity_id,source_name,target_entity_id,target_name,relationship_type,ownership_percent,valid_from,valid_to',{or:'(source_entity_id.eq.'+id+',target_entity_id.eq.'+id+')'}):Promise.resolve(null),
 event?load('Related developments','pc_event_relationships','from_event_id,to_event_id,relationship_type,claim_status',{or:'(from_event_id.eq.'+id+',to_event_id.eq.'+id+')',claim_status:'eq.verified'}):Promise.resolve(null),
 event?load('Geography','pc_event_locations','location_name,country,latitude,longitude,accuracy',{event_id:eq}):Promise.resolve(null),
 company?load('Company developments','pc_event_entity_links','event_id,role,attribution_status',{entity_id:eq}):Promise.resolve(null)]);
 const refs:{kind:string;id:string;role:string}[]=[];
 function add(k:unknown,i:unknown,r:unknown){const t=({entity:'company',company:'company',mobile_asset:'vessel',vessel:'vessel',asset:'asset',port:'asset',contract:'contract',project:'project',event:'event'} as Record<string,string>)[String(k)];if(t&&valid(i)&&i!==id)refs.push({kind:t,id:String(i),role:String(r||'Related record')});}
 if(asset){
 const [terminal,children,berth,berths,base]=await Promise.all([
 load('Terminal specifications','pc_terminal_details','parent_port_asset_id,terminal_type,terminal_code,owner_entity_id,operator_entity_id,concession_holder_entity_id,berth_count,quay_length_m,max_draught_m,site_area_sqm,yard_area_sqm',{asset_id:eq}),
 load('Terminals','pc_terminal_details','asset_id',{parent_port_asset_id:eq}),
 load('Berth specifications','pc_berth_details','terminal_asset_id,berth_code,berth_type,length_m,depth_m,max_vessel_length_m,published_draft_m,published_max_dwt_tonnes,max_arrival_draught_m,max_sailing_draught_m,approach_depth_m,loading_tonnes_per_hour,discharge_tonnes_per_hour,status',{asset_id:eq}),
 load('Berths','pc_berth_details','asset_id,berth_code,berth_type,length_m,depth_m,published_draft_m,published_max_dwt_tonnes',{terminal_asset_id:eq}),
 load('Asset operators','pc_assets','owner_entity_id,operator_entity_id',{asset_id:eq})
 ]);
 for(const r of terminal.rows){add('asset',r.parent_port_asset_id,'Parent port');add('entity',r.owner_entity_id,'Owner');add('entity',r.operator_entity_id,'Operator');add('entity',r.concession_holder_entity_id,'Concession holder');}
 for(const r of children.rows)add('asset',r.asset_id,'Terminal');
 for(const r of berth.rows)add('asset',r.terminal_asset_id,'Parent terminal');
 for(const r of berths.rows)add('asset',r.asset_id,'Berth');
 for(const r of base.rows){add('entity',r.owner_entity_id,'Owner');add('entity',r.operator_entity_id,'Operator');}
 sections.push(terminal,berth,...[children,berths,base].filter(s=>s.unavailable));
 }
 for(const r of roles?.rows||[]){if(['rejected','superseded','deleted'].includes(String(r.role_status)))continue;add('entity',r.entity_id,r.precise_role||r.asset_role);add('asset',r.asset_id,r.precise_role||r.asset_role);add('mobile_asset',r.mobile_asset_id,r.precise_role||r.asset_role);}
 for(const r of contractLinks?.rows||[])add('contract',r.contract_id,r.relationship_type);
 for(const r of projectLinks?.rows||[])add('project',r.project_id,r.relationship_type);
 for(const r of edges?.rows||[]){const out=r.source_id===id;add(out?r.target_type:r.source_type,out?r.target_id:r.source_id,r.relationship_type);}
 for(const r of graph?.rows||[])add('company',r.source_entity_id===id?r.target_entity_id:r.source_entity_id,r.relationship_type);
 for(const x of [directEvents,genericEvents,entityEvents])for(const r of x?.rows||[])add('event',r.event_id,r.relation_type||r.relationship||r.role);
 for(const r of relations?.rows||[])add('event',r.from_event_id===id?r.to_event_id:r.from_event_id,r.relationship_type);
 if(event){const [a,c,g]=await Promise.all([load('Infrastructure','pc_event_asset_links','asset_id,relation_type',{event_id:eq}),load('Organisations','pc_event_entity_links','entity_id,role,attribution_status',{event_id:eq}),load('Connected records','pc_event_links','linked_type,linked_id,relationship',{event_id:eq})]);for(const r of a.rows)add('asset',r.asset_id,r.relation_type);for(const r of c.rows)add('company',r.entity_id,r.role);for(const r of g.rows)add(r.linked_type,r.linked_id,r.relationship);sections.push(...[a,c,g].filter(x=>x.unavailable));tasks.push(load('Sources & references','pc_event_evidence','document_title,original_url,published_at',{event_id:eq}),load('Recorded updates','pc_event_updates','summary,occurred_at,reported_at',{event_id:eq}));}
 const models:Record<string,[string,string,string]>={company:['pc_entities','entity_id','name'],vessel:['pc_mobile_assets','mobile_asset_id','name,imo,subtype'],asset:['pc_assets','asset_id','name,country,subtype'],contract:['pc_contracts','contract_id','contract_name,reported_value,currency,scope_summary,announced_date'],project:['pc_project_registry','project_id','project_name,project_stage,country'],event:['pc_events','event_id','title,start_date,location']};
 const connections=await Promise.all(Object.keys(models).map(async k=>{const list=refs.filter(r=>r.kind===k);if(!list.length)return [];const [table,key,fields]=models[k];const ids=[...new Set(list.map(r=>r.id))];const result=await load(k,table,key+','+fields,{[key]:'in.('+ids.join(',')+')',record_status:'in.(active,approved,verified)'});if(result.unavailable)sections.push(result);return result.rows.map(row=>({kind:k,id:String(row[key]),name:String(row.name||row.contract_name||row.project_name||row.title||''),roles:[...new Set(list.filter(r=>r.id===row[key]).map(r=>r.role))],detail:row}));}));
 sections.push(...await Promise.all(tasks),...[roles,contractLinks,projectLinks,directEvents,genericEvents,edges,graph,relations,entityEvents].filter((x):x is Section=>!!x&&x.unavailable));if(locations)sections.push(locations);
 return {sections,connections:connections.flat().filter(x=>x.name)};
}
