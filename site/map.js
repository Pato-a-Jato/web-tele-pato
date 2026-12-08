import {CONFIG} from './config.js';
import {validGPS} from './data.js';
import {headings,newSegment,gpsTime} from './map-heading.js';
const iconURL=new URL('./assets/popygua-marker.png',import.meta.url).href;
let courses=[],courseByKey=new Map(),markerMode='car';
const pointKey=p=>p.sk??`${p.boot_id}:${p.sequence}:${p.timestamp_ms}`;
function markerBody(){const body=document.createElement('div');body.className='pj-marker';const img=document.createElement('img');img.src=iconURL;img.alt='';img.draggable=false;const dot=document.createElement('span');dot.className='pj-dot';body.append(img,dot);img.addEventListener('error',()=>{body.classList.remove('is-car');img.style.display='none';dot.style.display='block';});return body;}
function paintMarker(body,heading){const img=body.querySelector('img'),dot=body.querySelector('.pj-dot');const car=markerMode==='car'&&Number.isFinite(heading)&&!(img.complete&&!img.naturalWidth);body.classList.toggle('is-car',car);img.style.display=car?'block':'none';dot.style.display=car?'none':'block';img.style.transform=`rotate(${heading??0}deg)`;body.title=car?'Popygua · rumo estimado pelo GNSS':'Posição GNSS · rumo não exibido';}
function googleMarker(){class VehicleOverlay extends google.maps.OverlayView{constructor(){super();this.position=null;this.heading=null;}onAdd(){this.body=markerBody();this.getPanes().overlayMouseTarget.appendChild(this.body);this.draw();}draw(){if(!this.body)return;this.body.style.display=this.position?'grid':'none';if(!this.position)return;const xy=this.getProjection()?.fromLatLngToDivPixel(this.position);if(!xy)return;this.body.style.left=xy.x+'px';this.body.style.top=xy.y+'px';paintMarker(this.body,this.heading);}onRemove(){this.body?.remove();this.body=null;}}const m=new VehicleOverlay();m.setMap(map);return m;}
function hideMarker(){if(engine==='google'){if(marker){marker.position=null;marker.draw();}}else if(marker){marker.remove();marker=null;}}
let map,engine,marker,paths=[],ready=null,lastPoints=[],follow=true,failed=false,cursor=undefined,mapRevision=0,fitted=false;
const el=()=>document.getElementById('map');
const provider=t=>document.getElementById('map-provider').textContent=t;
function script(src,integrity){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=true;if(integrity){s.integrity=integrity;s.crossOrigin='anonymous';}const timer=setTimeout(()=>{s.remove();reject(Error('Mapa indisponível'));},15000);s.onload=()=>{clearTimeout(timer);resolve();};s.onerror=()=>{clearTimeout(timer);reject(Error('Mapa indisponível'));};document.head.append(s);});}
function placeholder(text){el().replaceChildren();const p=document.createElement('div');p.className='map-placeholder';p.textContent=text;el().append(p);}
async function init(skipGoogle=false){
  if(CONFIG.googleMapsKey&&!skipGoogle){
    try{
      await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Google Maps não respondeu')),15000);window.pjMapReady=()=>{clearTimeout(timeout);resolve();};window.gm_authFailure=()=>{clearTimeout(timeout);reject(Error('Chave Google Maps inválida'));if(engine==='google'){void fallbackGoogle();}};script('https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key:CONFIG.googleMapsKey,loading:'async',callback:'pjMapReady',v:'weekly',language:'pt-BR'})).catch(e=>{clearTimeout(timeout);reject(e);});});
      engine='google';map=new google.maps.Map(el(),{center:{lat:0,lng:0},zoom:2,mapTypeId:'roadmap',streetViewControl:false,fullscreenControl:true,gestureHandling:'greedy'});
      marker=googleMarker();
      map.addListener('dragstart',()=>setFollow(false));provider('Google Maps · posição e trilha');return;
    }catch(e){console.warn('Google Maps indisponível, usando alternativa.',e);el().replaceChildren();}
  }
  try{
    const link=document.createElement('link');link.rel='stylesheet';link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';link.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';link.crossOrigin='';document.head.append(link);
    await script('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js','sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=');engine='leaflet';map=L.map(el()).setView([0,0],2);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
    map.on('dragstart',()=>setFollow(false));provider(CONFIG.googleMapsKey?'OpenStreetMap · alternativa ao Google Maps':'OpenStreetMap · configure a chave para Google Maps');
  }catch(e){failed=true;provider('Mapa indisponível');placeholder('Não foi possível carregar o mapa. Verifique a conexão. As coordenadas continuam no painel.');}
}
async function fallbackGoogle(){
 if(engine!=='google')return;
 engine=null;map=null;marker?.setMap(null);marker=null;paths.forEach(line=>line.setMap(null));paths=[];fitted=false;
 el().replaceChildren();ready=init(true);
 await updateMap(lastPoints,cursor);
}
function setFollow(on){follow=on;const b=document.getElementById('follow');b.textContent=`Seguir: ${on?'ON':'OFF'}`;b.setAttribute('aria-pressed',String(on));}
export function bindMap(){const select=document.getElementById('map-marker');try{markerMode=localStorage.getItem('pj_marker_v07')==='dot'?'dot':'car';}catch{}select.value=markerMode;select.onchange=()=>{markerMode=select.value;try{localStorage.setItem('pj_marker_v07',markerMode);}catch{}setMapCursor(cursor);};document.getElementById('follow').onclick=()=>{setFollow(!follow);if(follow&&(cursor===undefined?lastPoints.at(-1):cursor))center(cursor===undefined?lastPoints.at(-1):cursor);};document.getElementById('fit').onclick=()=>{setFollow(false);fit();};placeholder('Aguardando uma posição GNSS válida.');provider('Mapa pronto para receber coordenadas');}
function center(p){if(!map)return;if(engine==='google'){map.panTo({lat:p.latitude,lng:p.longitude});}else{map.panTo([p.latitude,p.longitude]);}}
function fit(){if(!map||!lastPoints.length)return;if(lastPoints.length===1){center(lastPoints[0]);map.setZoom(17);return;}if(engine==='google'){const bounds=new google.maps.LatLngBounds();lastPoints.forEach(p=>bounds.extend({lat:p.latitude,lng:p.longitude}));map.fitBounds(bounds,45);}else{map.fitBounds(lastPoints.map(p=>[p.latitude,p.longitude]),{padding:[35,35],maxZoom:18});}}
function segments(points){const result=[];for(const p of points){const last=result.at(-1)?.at(-1);if(newSegment(last,p))result.push([p]);else result.at(-1).push(p);}return result;}
export function setMapCursor(point){cursor=point;if(!map)return;const current=point===undefined?lastPoints.at(-1):point;if(!current){hideMarker();return;}const heading=courseByKey.get(pointKey(current))??null;if(engine==='google'){marker.position=new google.maps.LatLng(current.latitude,current.longitude);marker.heading=heading;marker.draw();}else{if(!marker){const body=markerBody();marker=L.marker([current.latitude,current.longitude],{icon:L.divIcon({className:'pj-icon',html:body,iconSize:[76,76],iconAnchor:[38,38]}),interactive:false}).addTo(map);}else marker.setLatLng([current.latitude,current.longitude]);const body=marker.getElement()?.querySelector('.pj-marker');if(body)paintMarker(body,heading);}if(follow)center(current);}
export async function updateMap(points,point=undefined){
  const revision=++mapRevision;
  cursor=point;
  const wasEmpty=!lastPoints.length;lastPoints=points.filter(validGPS).sort((a,b)=>gpsTime(a)-gpsTime(b));
  courses=headings(lastPoints);courseByKey=new Map(lastPoints.map((p,i)=>[pointKey(p),courses[i]]));
  if(!lastPoints.length&&!map&&!ready)return;
  if(!ready){el().replaceChildren();ready=init();}await ready;if(revision!==mapRevision||failed||!map)return;
  if(!lastPoints.length){for(const line of paths){if(engine==='google')line.setMap(null);else line.remove();}paths=[];fitted=false;hideMarker();if(engine==='google'){map.setCenter({lat:0,lng:0});map.setZoom(2);}else map.setView([0,0],2);return;}

  const groups=segments(lastPoints).filter(s=>s.length>=2);
  groups.forEach((s,i)=>{
    if(engine==='google'){
      const path=s.map(p=>({lat:p.latitude,lng:p.longitude}));
      if(paths[i])paths[i].setPath(path);
      else paths.push(new google.maps.Polyline({map,path,strokeColor:'#FBCC05',strokeWeight:5,strokeOpacity:1}));
    }else{
      const path=s.map(p=>[p.latitude,p.longitude]);
      if(paths[i])paths[i].setLatLngs(path);
      else paths.push(L.polyline(path,{color:'#FBCC05',weight:5,opacity:1}).addTo(map));
    }
  });
  while(paths.length>groups.length){const line=paths.pop();if(engine==='google')line.setMap(null);else line.remove();}
  setMapCursor(cursor);
  if(wasEmpty||!fitted){fit();fitted=true;}
}
