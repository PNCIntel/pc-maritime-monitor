import Link from 'next/link';

type CompanyEdge={company:Record<string,unknown>;role:Record<string,unknown>};
export default function CorporateGraph({root,connections}:{root:string;connections:CompanyEdge[]}){
 const peers=[...new Map(connections.filter(x=>x.company.entity_id).map(x=>[String(x.company.entity_id),x])).values()];
 const shown=peers.slice(0,10);
 return <div className="btw-corporate-graph" aria-label="Corporate relationship graph" style={{border:'1px solid var(--border,#718096)',borderRadius:12,padding:16,marginBottom:20}}>
  <div style={{fontWeight:700,marginBottom:8}}>Corporate relationship graph</div>
  <p style={{fontSize:13}}>Select a company to follow a recorded link. Relationship descriptions do not establish unrecorded legal ownership.</p>
  <div style={{position:'relative',maxWidth:800,height:350,margin:'0 auto'}}>
   <svg viewBox="0 0 800 350" preserveAspectRatio="none" role="img" aria-label="Radial company connections" style={{position:'absolute',width:'100%',height:'100%'}}>
    {shown.map((n,i)=>{const a=-Math.PI/2+i*2*Math.PI/Math.max(shown.length,1);return <line key={String(n.company.entity_id)} x1="400" y1="175" x2={400+Math.cos(a)*290} y2={175+Math.sin(a)*118} stroke="#b99a63" strokeWidth="2"/>})}
   </svg>
   <div style={{position:'absolute',left:'50%',top:'50%',transform:'translate(-50%,-50%)',background:'#21354b',color:'white',padding:'12px 16px',borderRadius:9,fontWeight:700,maxWidth:180,textAlign:'center'}}>{root}</div>
   {shown.map((n,i)=>{const a=-Math.PI/2+i*2*Math.PI/Math.max(shown.length,1);return <Link key={String(n.company.entity_id)} href={'/record/company/'+encodeURIComponent(String(n.company.entity_id))} style={{position:'absolute',left:(50+Math.cos(a)*36.25)+'%',top:(50+Math.sin(a)*33.7)+'%',transform:'translate(-50%,-50%)',background:'#e5edf6',color:'#24374e',border:'1px solid #a5b7ca',borderRadius:7,padding:'7px 9px',textAlign:'center',fontSize:12,maxWidth:148,textDecoration:'none'}}><strong>{String(n.company.name||n.company.entity_id)}</strong><span style={{display:'block',fontSize:10,marginTop:3}}>{String(n.role.relationship_type||'connected').replaceAll('_',' ')}</span></Link>})}
  </div>
  {peers.length>10?<details><summary>Show all {peers.length} connected companies</summary><ul>{peers.map(n=><li key={String(n.company.entity_id)}><Link href={'/record/company/'+encodeURIComponent(String(n.company.entity_id))}>{String(n.company.name||n.company.entity_id)}</Link> — {String(n.role.relationship_type||'connected').replaceAll('_',' ')}</li>)}</ul></details>:null}
 </div>;
}
