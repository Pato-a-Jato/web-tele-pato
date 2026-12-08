// Self-contained engine: used by React and embedded in offline HTML exports.
// Every x coordinate is the AWS reception timestamp. No resampling or interpolation of values.
export function temporalEngine() {
  const colors=['#FBCC05','#72b9ef','#69dca2','#fb7185','#c4a5ff','#f5a66a','#a9d9ed','#f3f4f6','#f472b6','#a3e635'];
  const zone='America/Sao_Paulo';
  const dateFmt=new Intl.DateTimeFormat('pt-BR',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3});
  const clockFmt=new Intl.DateTimeFormat('pt-BR',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const dayFmt=new Intl.DateTimeFormat('pt-BR',{timeZone:zone,day:'2-digit',month:'2-digit'});
  const formatTime=t=>Number.isFinite(t)?dateFmt.format(t):'—';
  const valueText=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('pt-BR',{maximumFractionDigits:d}):'—';
  function prepare(specs,rows){
    return specs.map((s,i)=>({...s,color:colors[i%colors.length],points:rows.filter(p=>p.source===s.source&&Number.isFinite(p.timestamp_ms)&&Number.isFinite(p.values[s.id])).map(p=>({t:p.timestamp_ms,v:p.values[s.id],boot:p.boot_id})).sort((a,b)=>a.t-b.t)}));
  }
  function previous(points,t,maxAge){
    let lo=0,hi=points.length;while(lo<hi){const m=(lo+hi)>>1;if(points[m].t<=t)lo=m+1;else hi=m;}
    const p=points[lo-1];return p&&t-p.t<=maxAge?p:null;
  }
  function tooltip(series,t,maxAge){return series.map(s=>({...s,points:undefined,sample:previous(s.points,t,maxAge)}));}
  function niceStep(span){const raw=span/3,p=Math.pow(10,Math.floor(Math.log10(raw))),q=raw/p;return (q<=1?1:q<=2?2:q<=2.5?2.5:q<=5?5:10)*p;}
  function groups(series){
    const result=new Map();for(const s of series){const key=s.unit||s.id; if(!result.has(key))result.set(key,{label:s.unit||s.label,series:[]});result.get(key).series.push(s);}
    return [...result.values()].map(g=>{let min=Infinity,max=-Infinity;for(const s of g.series)for(const p of s.points){min=Math.min(min,p.v);max=Math.max(max,p.v);}if(!Number.isFinite(min)){min=0;max=1;}
      if(g.series.some(s=>['rpm','velocidade_kmh','gps_speed'].includes(s.id)))min=Math.min(0,min);
      if(min===max){const margin=Math.max(Math.abs(min)*.05,.5);min-=margin;max+=margin;}
      const step=niceStep(max-min),low=Math.floor(min/step)*step,high=Math.ceil(max/step)*step;return {...g,min:low,max:high,step};});
  }
  function layout(series,width,bounds){
    const gs=groups(series),left=width<550?66:82,right=width<550?10:20,top=10,lane=142,gap=12,bottom=43;
    const start=bounds?.[0],end=bounds?.[1],plotWidth=Math.max(1,width-left-right);
    const height=gs.length?top+gs.length*(lane+gap)-gap+bottom:170;
    return {width,height,left,right,top,lane,gap,bottom,groups:gs,start,end,plotWidth,x:t=>left+(t-start)/Math.max(1,end-start)*plotWidth,timeAt:x=>Math.round(start+Math.max(0,Math.min(1,(x-left)/plotWidth))*(end-start))};
  }
  function ticks(start,end,count){
    if(start===end)return [start];
    const steps=[1,10,100,250,500,1000,2000,5000,10000,15000,30000,60000,120000,300000,600000,900000,1800000,3600000,7200000,10800000,21600000,43200000,86400000];
    const step=steps.find(n=>n>=(end-start)/count)||86400000*Math.ceil((end-start)/count/86400000);
    const out=[];for(let t=Math.ceil(start/step)*step;t<=end;t+=step)out.push(t);return out.length?out:[start,end];
  }
  function axisTime(t,span,across){return (across?dayFmt.format(t)+' ':'')+clockFmt.format(t)+(span<4000?'.'+String(t%1000).padStart(3,'0'):'');}
  function paint(canvas,l,cursor){
    const dpr=Math.min(2,globalThis.devicePixelRatio||1),w=l.width,h=l.height;canvas.style.height=h+'px';canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const c=canvas.getContext('2d');if(!c)return;c.scale(dpr,dpr);c.font='11px system-ui';c.fillStyle='#aeb2b9';
    if(!Number.isFinite(l.start)||!l.groups.length){c.fillText('Sem dados no período',15,28);return;}
    const xt=ticks(l.start,l.end,Math.max(2,Math.floor(l.plotWidth/115))),across=dayFmt.format(l.start)!==dayFmt.format(l.end);
    const line=(x1,y1,x2,y2)=>{c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();};
    l.groups.forEach((g,i)=>{
      const top=l.top+i*(l.lane+l.gap),y0=top+22,y1=top+l.lane, Y=v=>y1-(v-g.min)/(g.max-g.min)*(y1-y0);
      c.fillStyle='#181a1e';c.fillRect(l.left,y0,l.plotWidth,y1-y0);c.textAlign='left';c.fillStyle='#e2e3e5';c.font='600 12px system-ui';c.fillText(g.label,l.left,top+13);c.font='11px system-ui';
      for(let v=g.min,n=0;v<=g.max+g.step*1e-6&&n<12;v+=g.step,n++){const y=Y(v);c.strokeStyle='#34373d';c.lineWidth=1;line(l.left,y,l.width-l.right,y);c.fillStyle='#aeb2b9';c.textAlign='right';c.fillText(valueText(Math.abs(v)<1e-10?0:v,Math.min(8,Math.max(2,-Math.floor(Math.log10(g.step))+1))),l.left-7,y+4);}
      c.strokeStyle='#30343a';for(const t of xt)line(l.x(t),y0,l.x(t),y1);
      c.save();c.beginPath();c.rect(l.left,y0,l.plotWidth,y1-y0);c.clip();
      for(const s of g.series){c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=1.8;c.beginPath();s.points.forEach((p,j)=>{const q=s.points[j-1],x=l.x(p.t),y=Y(p.v);if(!q||p.boot!==q.boot||p.t-q.t>30000)c.moveTo(x,y);else c.lineTo(x,y);});c.stroke();
        // Isolated samples and endpoints of discontinuities must not disappear.
        s.points.forEach((p,j)=>{const q=s.points[j-1],r=s.points[j+1],gapBefore=!q||q.boot!==p.boot||p.t-q.t>30000,gapAfter=!r||r.boot!==p.boot||r.t-p.t>30000;if((gapBefore&&gapAfter)||s.points.length<80){c.beginPath();c.arc(l.x(p.t),Y(p.v),2.2,0,Math.PI*2);c.fill();}});
      }c.restore();
      if(Number.isFinite(cursor)){c.strokeStyle='#f2f2f2';c.lineWidth=1;c.setLineDash([5,4]);line(l.x(cursor),y0,l.x(cursor),y1);c.setLineDash([]);}
    });
    c.fillStyle='#aeb2b9';c.textAlign='center';c.font='11px system-ui';for(const t of xt){const x=l.x(t),label=axisTime(t,l.end-l.start,across),half=c.measureText(label).width/2;c.fillText(label,Math.max(half+2,Math.min(w-half-2,x)),h-22);}c.fillText('Tempo de recepção AWS · Brasília',w/2,h-5);
  }
  return {prepare,tooltip,layout,paint,formatTime,valueText,previous,groups,ticks};
}
