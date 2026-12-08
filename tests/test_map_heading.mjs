import assert from 'node:assert/strict';
import {displacement,headings} from '../site/map-heading.js';
const p=(latitude,longitude,t,boot_id=1,velocidade_kmh=20)=>({latitude,longitude,gps_timestamp_ms:t,boot_id,velocidade_kmh});
const a=p(0,0,0),n=p(.0001,0,1000),e=p(0,.0001,1000);
assert.equal(displacement(a,n).bearing,0);assert.equal(displacement(a,e).bearing,90);
assert(displacement(a,n).meters>10);assert.deepEqual(headings([a,n,p(.000101,0,2000,1,0)]),[null,0,0]);
assert.deepEqual(headings([a,e,p(0,.0002,2000,2)]),[null,90,null]);assert.deepEqual(headings([a,e,p(0,.0002,40000)]),[null,90,null]);
assert.deepEqual(headings([a,p(0,.000001,1000)]),[null,null]);assert.deepEqual(headings([a,p(0,.0001,1000,1,0)]),[null,null]);
console.log('8 verificações de rumo GNSS aprovadas');
