// Course over ground, not vehicle attitude. Do not infer direction from stationary jitter.
export const gpsTime=p=>p.gps_timestamp_ms??p.timestamp_ms;
export function displacement(a,b){const rad=Math.PI/180,lat1=a.latitude*rad,lat2=b.latitude*rad,dlat=lat2-lat1,dlon=(b.longitude-a.longitude)*rad;
 const h=Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;
 const meters=6371000*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
 const bearing=(Math.atan2(Math.sin(dlon)*Math.cos(lat2),Math.cos(lat1)*Math.sin(lat2)-Math.sin(lat1)*Math.cos(lat2)*Math.cos(dlon))/rad+360)%360;
 return {meters,bearing};}
export function newSegment(a,b){return !a||a.boot_id!==b.boot_id||gpsTime(b)-gpsTime(a)>30000||gpsTime(b)<gpsTime(a);}
export function headings(points){let anchor=null,previous=null,heading=null;return points.map(p=>{if(newSegment(previous,p)){anchor=p;heading=null;}else{if(gpsTime(p)-gpsTime(anchor)>30000)anchor=previous;const d=displacement(anchor,p);if(d.meters>=5&&gpsTime(p)>gpsTime(anchor)&&(!Number.isFinite(p.velocidade_kmh)||p.velocidade_kmh>=3)){heading=d.bearing;anchor=p;}}previous=p;return heading;});}
