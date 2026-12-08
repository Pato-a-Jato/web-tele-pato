import {CONFIG} from './config.js';
const base = () => CONFIG.cognitoDomain.replace(/\/$/,'');
const callback = () => location.origin + location.pathname;
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
let token=null, expiry=0;
export function configured(){return Boolean(CONFIG.apiBase && CONFIG.cognitoDomain && CONFIG.clientId);}
export function accessToken(){return Date.now()<expiry-5000 ? token : null;}
export async function login(){
  if(!configured()) throw Error('Preencha config.js primeiro.');
  const verifier=encode(crypto.getRandomValues(new Uint8Array(48))), state=encode(crypto.getRandomValues(new Uint8Array(24)));
  const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  sessionStorage.setItem('pj_oauth',JSON.stringify({verifier,state,created:Date.now()}));
  location.assign(base()+'/oauth2/authorize?'+new URLSearchParams({response_type:'code',client_id:CONFIG.clientId,redirect_uri:callback(),scope:CONFIG.scope,state,code_challenge:challenge,code_challenge_method:'S256'}));
}
export async function finishLogin(){
  const params=new URLSearchParams(location.search);
  if(!params.has('code')&&!params.has('error'))return false;
  const saved=sessionStorage.getItem('pj_oauth');sessionStorage.removeItem('pj_oauth');
  history.replaceState({},'',callback());
  if(params.has('error'))throw Error('Login recusado pelo Cognito.');
  const s=saved?JSON.parse(saved):null;
  if(!s||s.state!==params.get('state')||Date.now()-s.created>600000)throw Error('Sessão de login inválida. Entre novamente.');
  const r=await fetch(base()+'/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:CONFIG.clientId,code:params.get('code'),redirect_uri:callback(),code_verifier:s.verifier})});
  if(!r.ok)throw Error('Não foi possível trocar o código de autenticação.');
  const x=await r.json();if(!x.access_token||!x.expires_in)throw Error('Token inválido.');
  token=x.access_token;expiry=Date.now()+Number(x.expires_in)*1000;return true;
}
export function logout(){token=null;expiry=0;sessionStorage.removeItem('pj_oauth');if(configured())location.assign(base()+'/logout?'+new URLSearchParams({client_id:CONFIG.clientId,logout_uri:callback()}));}
