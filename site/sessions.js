import {CONFIG} from './config.js';
export async function sessionRequest(path='/sessions',body=null){
 const res=await fetch(CONFIG.apiBase.replace(/\/$/,'')+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(15000)});
 const data=await res.json();if(!res.ok)throw Error(data.error||`Sessões: HTTP ${res.status}`);return data;
}
export function demoSessions(){try{return JSON.parse(localStorage.getItem('pj_sessions_'+CONFIG.device+'_demo')||'[]');}catch{return [];}}
export function storeDemoSessions(rows){localStorage.setItem('pj_sessions_'+CONFIG.device+'_demo',JSON.stringify(rows));}
