import {Kind,Row,links,vesselCompanies,companyNetwork} from './data';
import {subjectSanctions} from './sanctions';
import {vesselPscHistory} from './psc';
import {vesselUaeRestrictionHistory} from './uae-restrictions';
import {vesselSourceHistory} from './source-history';
import {vesselWelfareHistory} from './welfare';


/**
 * Shared, identity-linked dossier reads. All ships use this model;
 * no hard-coded IMO, name, owner, sanction programme, or special vessel paths.
 * The caller supplies the canonical record and the loader retrieves its
 * related PSC, sanctions, port restrictions, events and company relationships.
 */
export async function loadDossier(kind:Kind,id:string,record:Row){
 const vessel=kind==='vessel';
 const company=kind==='company';
 const [related,graph,sanctions,network,psc,uaeRestrictions,sourceHistory,welfare]=await Promise.all([
   links(kind,id,record),
   vessel?vesselCompanies(id):Promise.resolve(null),
   vessel||company?subjectSanctions(kind as 'vessel'|'company',id):Promise.resolve(null),
   company?companyNetwork(id):Promise.resolve(null),
   vessel?vesselPscHistory(id):Promise.resolve(null),
   vessel?vesselUaeRestrictionHistory(id):Promise.resolve(null),
   vessel?vesselSourceHistory(id):Promise.resolve(null),
   vessel?vesselWelfareHistory(id):Promise.resolve(null),
 ]);
 return {related,graph,sanctions,network,psc,uaeRestrictions,sourceHistory,welfare};
}
