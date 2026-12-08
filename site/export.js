import {temporalEngine} from './temporal-chart.js';
// Export only loaded samples and explicitly selected fields. No credentials or network calls.
export function selectedRows(can,gps,specs){
  return [['CAN',can],['GPS',gps]].flatMap(([source,rows])=>{
    const fields=specs.filter(s=>s.source===source);
    if(!fields.length)return [];
    return rows.map(p=>({source,timestamp_ms:p.timestamp_ms,boot_id:p.boot_id,sequence:p.sequence,values:Object.fromEntries(fields.map(s=>[s.id,Number.isFinite(p[s.key])?p[s.key]:null]))}));
  }).sort((a,b)=>a.timestamp_ms-b.timestamp_ms);
}
export function csvText(rows,specs){
  return [['source','timestamp_ms','timestamp_utc','boot_id','sequence',...specs.map(s=>s.id)].join(','),...rows.map(p=>[p.source,p.timestamp_ms,new Date(p.timestamp_ms).toISOString(),p.boot_id??'',p.sequence??'',...specs.map(s=>p.values[s.id]??'')].join(','))].join('\r\n');
}
// This function is embedded into the exported HTML, with no outside dependencies.
function report(data,engineFactory){
  const engine=engineFactory();
  const $=id=>document.getElementById(id), rows=data.rows, specs=data.specs;
  const lo=rows[0].timestamp_ms,hi=rows.at(-1).timestamp_ms;
  const series=specs.map(s=>({...s,points:rows.filter(p=>p.source===s.source&&Number.isFinite(p.values[s.id]))}));
  let combinedLayout=null,prepared=[];
  const combined=$('combined'),tooltip=$('chart-tooltip'),crosshair=$('chart-crosshair');
  function hideHover(){tooltip.hidden=true;crosshair.hidden=true;}
  function pointer(e){const r=combined.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(!combinedLayout||x<combinedLayout.left||x>combinedLayout.width-combinedLayout.right||y<combinedLayout.top||y>combinedLayout.height-combinedLayout.bottom)return null;return {x,y,t:combinedLayout.timeAt(x)};}
  combined.onpointermove=e=>{const p=pointer(e);if(!p){hideHover();return;}const l=combinedLayout;crosshair.hidden=false;crosshair.style.left=l.x(p.t)+'px';crosshair.style.top=l.top+'px';crosshair.style.bottom=l.bottom+'px';tooltip.hidden=false;tooltip.replaceChildren();const h=document.createElement('strong');h.textContent=engine.formatTime(p.t);tooltip.append(h);const sub=document.createElement('small');sub.textContent='Últimas amostras até este instante';tooltip.append(sub);for(const s of engine.tooltip(prepared,p.t,data.maxAge)){const row=document.createElement('div');row.className='tooltip-row';const dot=document.createElement('i');dot.style.background=s.color;const label=document.createElement('div');label.textContent=s.label;if(s.sample){const age=document.createElement('small');age.textContent=engine.formatTime(s.sample.t)+' · idade '+((p.t-s.sample.t)/1000).toFixed(3)+' s';label.append(age);}const v=document.createElement('b');v.textContent=s.sample?engine.valueText(s.sample.v,s.digits??2)+(s.unit?' '+s.unit:''):'—';row.append(dot,label,v);tooltip.append(row);}tooltip.style.left=p.x>l.width/2?'auto':(p.x+14)+'px';tooltip.style.right=p.x>l.width/2?(l.width-p.x+14)+'px':'auto';tooltip.style.top=Math.max(0,Math.min(p.y-12,l.height-tooltip.offsetHeight))+'px';};
  combined.onpointerleave=hideHover;combined.onclick=e=>{const p=pointer(e);if(p){playing=false;t=p.t;draw();}};
  const fmt=t=>engine.formatTime(t);
  let t=lo,playing=false,last=0;
  $('title').textContent=data.title;$('note').textContent=data.note+' | Horários de recepção AWS em Brasília (ou simulados). Sem interpolação.';
  $('seek').min=lo;$('seek').max=hi;$('seek').value=lo;
  for(const s of series){const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.checked=true;c.onchange=draw;s.control=c;label.append(c,document.createTextNode(' '+s.label+(s.unit?' ('+s.unit+')':'')));$('series').append(label);}
  function prev(points){let l=0,h=points.length;while(l<h){const m=(l+h)>>1;if(points[m].timestamp_ms<=t)l=m+1;else h=m;}const p=points[l-1];return p&&t-p.timestamp_ms<=data.maxAge?p:null;}
  function draw(){
    $('seek').value=t;$('time').textContent=fmt(t);$('values').replaceChildren();$('charts').replaceChildren();
    const visible=series.filter(s=>s.control.checked),colors=['#FBCC05','#72b9ef','#69dca2','#fb7185','#c4a5ff','#f5a66a','#a9d9ed','#fff'];
    prepared=engine.prepare(visible,rows);
    combinedLayout=engine.layout(prepared,Math.max(1,Math.round(combined.getBoundingClientRect().width)),[lo,hi]);
    engine.paint(combined,combinedLayout,t);hideHover();
    $('legend').replaceChildren();for(const s of prepared){const l=document.createElement('span');l.textContent='● '+s.label+' ';l.style.color=s.color;$('legend').append(l);}
    for(const s of series.filter(x=>x.control.checked)){
      const p=prev(s.points),v=document.createElement('div');v.className='value';v.textContent=s.label+': '+(p?p.values[s.id]+' '+s.unit+' · '+fmt(p.timestamp_ms):'sem amostra próxima');$('values').append(v);
      const wrap=document.createElement('section'),heading=document.createElement('h3'),cv=document.createElement('canvas');heading.textContent=s.label+' ('+(s.unit||'bruto')+')';cv.width=1000;cv.height=160;wrap.append(heading,cv);$('charts').append(wrap);const ctx=cv.getContext('2d');ctx.font='12px system-ui';ctx.fillStyle='#aaa';if(!s.points.length){ctx.fillText('Sem dados',20,30);continue;}
      const nums=s.points.map(p=>p.values[s.id]);let min=Math.min(...nums),max=Math.max(...nums);if(min===max){min-=1;max+=1;}const X=n=>64+(n-lo)/Math.max(1,hi-lo)*920,Y=n=>134-(n-min)/(max-min)*118;
      for(let i=0;i<4;i++){const val=min+(max-min)*i/3,y=Y(val);ctx.strokeStyle='#393b40';ctx.beginPath();ctx.moveTo(64,y);ctx.lineTo(984,y);ctx.stroke();ctx.fillStyle='#ccc';ctx.fillText(val.toLocaleString('pt-BR',{maximumFractionDigits:3}),4,y+4);}
      ctx.strokeStyle='#FBCC05';ctx.lineWidth=2;ctx.beginPath();s.points.forEach((p,i)=>{const q=s.points[i-1];if(!q||q.boot_id!==p.boot_id||p.timestamp_ms-q.timestamp_ms>30000)ctx.moveTo(X(p.timestamp_ms),Y(p.values[s.id]));else ctx.lineTo(X(p.timestamp_ms),Y(p.values[s.id]));});ctx.stroke();if(s.points.length===1){ctx.fillStyle='#FBCC05';ctx.beginPath();ctx.arc(X(s.points[0].timestamp_ms),Y(s.points[0].values[s.id]),3,0,Math.PI*2);ctx.fill();}
      ctx.strokeStyle='#fff';ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(X(t),16);ctx.lineTo(X(t),134);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#ccc';ctx.fillText(fmt(lo),64,154);ctx.textAlign='right';ctx.fillText(fmt(hi),984,154);cv.onclick=e=>{const r=cv.getBoundingClientRect();playing=false;t=Math.round(lo+Math.max(0,Math.min(1,((e.clientX-r.left)/r.width*1000-64)/920))*(hi-lo));draw();};
    }
    $('play').textContent=playing?'Pausar':'Reproduzir';
  }
  window.addEventListener('resize',draw);
  $('seek').oninput=()=>{playing=false;t=Number($('seek').value);draw();};$('play').onclick=()=>{playing=!playing;if(playing&&t>=hi)t=lo;last=performance.now();draw();};setInterval(()=>{if(!playing)return;const now=performance.now();t=Math.min(hi,t+(now-last)*Number($('rate').value));last=now;if(t>=hi)playing=false;draw();},250);draw();
}
export function htmlReport(rows,specs,meta){
  if(!rows.length)throw Error('Sem dados nos parâmetros selecionados.');
  const data=JSON.stringify({rows,specs,...meta}).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pato a Jato | Revisão exportada</title><style>body{font:15px system-ui;background:#101113;color:#eee;margin:0 auto;max-width:1150px;padding:24px}h1,h3{color:#FBCC05}section,.value{background:#1b1d20;padding:12px;border-radius:6px;margin:8px 0}canvas{width:100%;height:auto;cursor:crosshair}#seek{width:100%;accent-color:#FBCC05}label{display:inline-block;margin:6px}button,select{padding:9px;color:#eee;background:#292b2f;border:1px solid #555;border-radius:5px}#values{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:6px}p{color:#bbb}.chart-wrap{position:relative}#chart-crosshair{position:absolute;width:1px;background:#fff;pointer-events:none}#chart-tooltip{position:absolute;pointer-events:none;z-index:2;background:#141518f5;border:1px solid #69614a;border-radius:7px;padding:12px;min-width:min(250px,90%);max-width:min(420px,90%);font-size:12px}#chart-tooltip strong{color:#FBCC05}#chart-tooltip small{display:block;color:#bbb;font-size:10px}.tooltip-row{display:grid;grid-template-columns:8px 1fr auto;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #303237}.tooltip-row i{width:7px;height:7px;border-radius:50%}.tooltip-row b{white-space:nowrap}@media(max-width:600px){#chart-tooltip{left:8px!important;right:8px!important;max-width:none;min-width:0}}</style><header><small>PATO A JATO / PJ · EXPORTAÇÃO LOCAL</small><h1 id="title"></h1><p id="note"></p></header><button id="play">Reproduzir</button> <select id="rate"><option>1</option><option selected>5</option><option>20</option></select> <strong id="time"></strong><input type="range" id="seek" step="1"><h2>Séries visíveis</h2><div id="series"></div><section><h3>Reprodução combinada</h3><p>Faixas em unidades reais e tempo comum. Passe o mouse para ver os valores; clique para selecionar o instante.</p><div class="chart-wrap"><canvas id="combined" width="1000" height="240"></canvas><div id="chart-crosshair" hidden></div><div id="chart-tooltip" hidden></div></div><div id="legend"></div></section><div id="values"></div><div id="charts"></div><script>(${report.toString()})(${data},${temporalEngine.toString()});</script></html>`;
}
export function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
