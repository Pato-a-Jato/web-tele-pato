import {temporalEngine} from './temporal-chart.js';
const engine=temporalEngine();
let model=null,layout=null,series=[],oldRows=null,oldSpecs=null,hover=null,initialized=false;
const $=id=>document.getElementById(id);
function hide(){hover=null;$('temporal-crosshair').hidden=true;$('temporal-tooltip').hidden=true;}
function tooltip(){
 if(!hover||!layout||!model?.bounds||!layout.groups.length){hide();return;}
 const t=layout.timeAt(hover.x),cross=$('temporal-crosshair'),box=$('temporal-tooltip');
 cross.hidden=false;cross.style.left=layout.x(t)+'px';cross.style.top=layout.top+'px';cross.style.bottom=layout.bottom+'px';
 const title=document.createElement('strong');title.textContent=engine.formatTime(t);
 const subtitle=document.createElement('small');subtitle.textContent='Últimas amostras até este instante';box.replaceChildren(title,subtitle);
 for(const s of engine.tooltip(series,t,model.maxAge)){
   const row=document.createElement('div');row.className='tooltip-row';const dot=document.createElement('i');dot.style.background=s.color;
   const label=document.createElement('div');label.textContent=s.label;
   if(s.sample){const age=document.createElement('small');age.textContent=engine.formatTime(s.sample.t)+' · idade '+engine.valueText((t-s.sample.t)/1000,3)+' s';label.append(age);}
   const value=document.createElement('b');value.textContent=s.sample?engine.valueText(s.sample.v,s.digits??2)+(s.unit?' '+s.unit:''):'—';row.append(dot,label,value);box.append(row);
 }
 box.hidden=false;box.style.left='';box.style.right='';if(hover.x>layout.width/2)box.style.right=Math.max(8,layout.width-hover.x+14)+'px';else box.style.left=Math.max(8,hover.x+14)+'px';
 box.style.top=Math.max(0,Math.min(hover.y-12,layout.height-box.offsetHeight))+'px';
}
function draw(){if(!model)return;const canvas=$('combined'),width=Math.round($('temporal-chart').clientWidth);if(width<=0)return;
 if(oldRows!==model.rows||oldSpecs!==model.specs){series=engine.prepare(model.specs,model.rows);oldRows=model.rows;oldSpecs=model.specs;}
 layout=engine.layout(series,width,model.bounds);engine.paint(canvas,layout,model.cursor);if(hover)tooltip();}
function position(e){if(!layout||!model?.bounds||!layout.groups.length)return null;const r=$('combined').getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;return x>=layout.left&&x<=layout.width-layout.right&&y>=layout.top&&y<=layout.height-layout.bottom?{x,y}:null;}
export function publishChart(next){model=next;if(!initialized){initialized=true;const c=$('combined');c.addEventListener('pointermove',e=>{hover=position(e);tooltip();});c.addEventListener('pointerleave',hide);c.addEventListener('click',e=>{const p=position(e);if(p)model.onSeek?.(layout.timeAt(p.x));});new ResizeObserver(draw).observe($('temporal-chart'));}draw();}
