import {readConfig} from "./config.js"
export {validate} from "./config.js"
// Supabase Auth via OAuth-PKCE. Only the short-lived verifier survives the redirect.
// Keep the session in this tab's memory. Never persist or keep provider credentials.
let cfg, session, renewing, lost=false
export let user
const callback=()=>new URL(location.pathname,location.origin).href
const stateKey=()=>"bade-pkce:"+cfg.url+location.pathname
const encode=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
export async function configure(){
  cfg=await readConfig()
  return Boolean(cfg)
}
export async function signIn(){
  const verifier=encode(crypto.getRandomValues(new Uint8Array(48)))
  const challenge=encode(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)))
  sessionStorage.setItem(stateKey(),JSON.stringify({verifier,start:Date.now()}))
  const params=new URLSearchParams({provider:"github",redirect_to:callback(),
    code_challenge:challenge,code_challenge_method:"s256"})
  location.assign(cfg.url+"/auth/v1/authorize?"+params)
}
async function request(path,body,token){
  const headers={"Content-Type":"application/json",apikey:cfg.publishableKey}
  if(token)headers.Authorization="Bearer "+token
  const abort=new AbortController()
  const timeout=setTimeout(()=>abort.abort(),25000)
  try{
    const res=await fetch(cfg.url+path,{method:"POST",headers,body:JSON.stringify(body),
      credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:abort.signal})
    const data=res.status===204?{}:await res.json()
    if(!res.ok){
      const notes={401:"登录已过期，请重新登录。",403:"账号没有此权限或门店已停用。",404:"未找到接口，请检查数据库脚本和配置。",429:"请求频繁，请稍后再试。"}
      const safe=["P0001","PT409"].includes(data.code) && typeof data.message==="string"
      const err=new Error(safe?data.message:(notes[res.status]||"请求未通过，请检查数据和服务配置。"))
      err.status=data.code==="PT409"?409:res.status
      throw err
    }
    return data
  }catch(e){
    if(e.status)throw e
    throw new Error("连接超时或网络异常。如正在报单，请在原核对页重试，避免重复报单。")
  }finally{clearTimeout(timeout)}
}
async function exchange(grant,data){
  const r=await request("/auth/v1/token?grant_type="+grant,data)
  if(!r?.access_token || !r?.refresh_token || !r?.user?.id || !Number(r.expires_in))
    throw new Error("登录结果无效，请重新登录。")
  if(session && session.id!==r.user.id)throw new Error("账号发生变化，请重新登录。")
  session={id:r.user.id,access:r.access_token,refresh:r.refresh_token,expires:Date.now()+1000*Number(r.expires_in)}
}
export async function complete(code){
  const state=sessionStorage.getItem(stateKey())
  sessionStorage.removeItem(stateKey())
  const record=state?JSON.parse(state):null
  if(!record?.verifier || Date.now()-record.start>15*60*1000 || !code)
    throw new Error("授权已失效，请在原浏览器重新登录。")
  await exchange("pkce",{auth_code:code,code_verifier:record.verifier})
  const me=await rpc("me")
  if(me?.kind!=="admin"){
    const err=new Error("没有管理权限。")
    err.status=403
    throw err
  }
  user=me
  return user
}
export function clearSite(){
  session=null
  lost=true
  document.querySelector("#panel")?.close()
  document.querySelector("#main").replaceChildren()
  location.replace(callback())
}
export async function signOut(){
  const token=session?.access
  try{ if(token)await request("/auth/v1/logout?scope=local",{},token) }
  finally{clearSite()}
}
async function access(){
  if(lost||!session)throw new Error("登录已失效。")
  if(session.expires<Date.now()+60000){
    if(!renewing)renewing=exchange("refresh_token",{refresh_token:session.refresh})
      .catch(e=>{ if(e.status===400||e.status===401)clearSite(); throw e })
      .finally(()=>{renewing=null})
    await renewing
  }
  return session.access
}
export async function rpc(op,p={}){
  try{
    return await request("/rest/v1/rpc/bade_rpc",{op,p},await access())
  }catch(e){
    if((e.status===401||e.status===403)&&user) clearSite()
    throw e
  }
}
