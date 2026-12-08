// All streams use AWS reception time, not a mixture of GNSS UTC and cloud time.
export function atOrBefore(rows,t,maxAge=20000){
 let lo=0,hi=rows.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].timestamp_ms<=t)lo=mid+1;else hi=mid;}
 const p=rows[lo-1];return p&&t-p.timestamp_ms<=maxAge?p:null;
}
export function snapshot(can,gps,t,maxAge=20000){
 const c=atOrBefore(can,t,maxAge),g=atOrBefore(gps,t,maxAge);
 return {can:c,gps:g,delta:c&&g?Math.abs(c.timestamp_ms-g.timestamp_ms):null};
}
export function elapsed(ms){const s=Math.max(0,Math.floor(ms/1000));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');}
