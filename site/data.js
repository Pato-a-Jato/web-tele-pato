import {CONFIG} from './config.js';
export const MAX_POINTS=10000;
export function merge(a,b,start,end){const map=new Map();for(const p of [...a,...b])if(Number.isFinite(p.timestamp_ms)&&p.timestamp_ms>=start&&p.timestamp_ms<=end)map.set(p.sk||`${p.timestamp_ms}:${p.boot_id}:${p.sequence}`,p);return [...map.values()].sort((x,y)=>x.timestamp_ms-y.timestamp_ms||String(x.sk).localeCompare(String(y.sk))).slice(-MAX_POINTS);}
// Preserve array identity when the overlap contains only identical records.
// A corrected record with the same key still triggers a redraw.
export function mergeChanged(previous,incoming,start,end){
 const next=merge(previous,incoming,start,end);
 const equal=(a,b)=>a===b||(Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&Object.is(a[k],b[k])));
 return next.length===previous.length&&next.every((p,i)=>equal(p,previous[i]))?previous:next;
}
export function pollDelay(interval,duration,failures=0){
 const period=Math.max(1000,interval||1000);
 return failures?Math.min(30000,period*2**Math.min(failures,5)):Math.max(0,period-duration);
}
// One query for both streams; adapt the unified wire schema to existing views.
export function validGPS(p){return !!p&&(p.gps_fix===true||(!('gps_fix' in p)&&p.fix===3))&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;}
export function splitTelemetry(items){
 const can=[],gps=[];
 for(const p of items){
  if(!Number.isFinite(p.timestamp_ms))continue;
  can.push(p);
  const base={pk:p.pk,sk:p.sk,timestamp_ms:p.timestamp_ms,boot_id:p.boot_id,sequence:p.sequence,gps_fix:p.gps_fix===true,fix:p.gps_fix===true?1:0};
  // Keep no-fix samples so loss of fix is visible; never reuse stale coordinates.
  gps.push(validGPS(p)?{...base,latitude:p.latitude,longitude:p.longitude,altitude_m:p.altitude_m,velocidade_kmh:p.velocidade_gps_kmh,satelites_usados:p.satelites,gps_timestamp_ms:Number.isFinite(p.gps_utc_epoch)&&p.gps_utc_epoch>0?p.gps_utc_epoch*1000:null}:base);
 }
 return {can,gps};
}
export async function fetchTelemetry(start,end,signal){
 let cursor=null,items=[];const seen=new Set();
 do{
  const q=new URLSearchParams({kind:'TELEMETRIA',start_ms:String(start),end_ms:String(end),limit:'500'});if(cursor)q.set('cursor',cursor);
  const res=await fetch(CONFIG.apiBase.replace(/\/$/,'')+'/telemetry?'+q,{cache:'no-store',signal});
  if(!res.ok)throw Error(`API HTTP ${res.status}`);
  const data=await res.json();if(!Array.isArray(data.items))throw Error('Resposta inválida da API');
  items.push(...data.items);cursor=data.next_cursor;
  if(cursor){if(typeof cursor!=='string'||seen.has(cursor))throw Error('Cursor inválido ou repetido');seen.add(cursor);}
 }while(cursor&&items.length<MAX_POINTS);
 return {...splitTelemetry(items.slice(0,MAX_POINTS)),truncated:!!cursor||items.length>MAX_POINTS};
}
// Demonstração determinística; não representa um veículo ou uma posição real medida.
export function demoStream(kind,start,end){const step=kind==='CAN'?5000:2000,items=[];const a=Math.max(Math.ceil(start/step)*step,Math.floor(end/step)*step-(MAX_POINTS-1)*step);for(let t=a;t<=end;t+=step){const n=Math.floor(t/step),theta=(t%180000)/180000*2*Math.PI,w=Math.sin(theta),v=Math.cos(theta);const common={sk:`${t}#DEMO#${n}`,timestamp_ms:t,boot_id:0,sequence:n};if(kind==='CAN')items.push({...common,rpm:Math.round(2450+530*w+100*Math.sin(n)),velocidade_kmh:Math.round((32+9*w)*10)/10,temperatura_motor_c:79+3*w,temperatura_ar_c:26+v,temperatura_oleo_c:83+2*w,temperatura_exaustao_c:410+35*w,temperatura_combustivel_c:28+v,pressao_oleo_bar:3.1+.3*w,pressao_combustivel_bar:2.5+.1*v,tps_percent:45+35*w,map_bar:.8+.12*w,marcha_raw:2,lambda_raw:100,erro_ecu_raw:0});else items.push({...common,latitude:-23.7015+.0008*w,longitude:-46.6975+.0011*v,gps_timestamp_ms:t-300,velocidade_kmh:32+8*w,altitude_m:760+2*v,fix:1,gps_fix:true,satelites_usados:8});}return {items,truncated:false};}
