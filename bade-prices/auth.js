import {readConfig} from "./config.js"
export {validate} from "./config.js"
let cfg,session,renewing,lost=false
export let user=null

export async function configure(){
  cfg=await readConfig()
  return Boolean(cfg)
}
function error(status,message){
  return Object.assign(new Error(message),{status})
}
async function request(path,body,access){
  const headers={"Content-Type":"application/json",apikey:cfg.publishableKey}
  if(access)headers.Authorization="Bearer "+access
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),25000)
  try{
    const res=await fetch(cfg.url+path,{method:"POST",headers,body:JSON.stringify(body),
      signal:controller.signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"error"})
    const data=res.status===204?null:await res.json().catch(()=>null)
    if(!res.ok){
      const messages={401:"需要重新登录。",403:"没有管理权限。",429:"请求频繁，请稍后再试。"}
      const safe=path==="/rest/v1/rpc/bade_rpc"&&["P0001","PT409"].includes(data?.code)
      throw error(res.status,safe?data.message:messages[res.status]||"请求未通过，请检查设置后重试。")
    }
    return data
  }catch(e){
    if(e.status)throw e
    throw error(0,"网络异常，请稍后重试。")
  }finally{clearTimeout(timer)}
}

function parse(data,expected){
  if(!data?.user?.id||!data.access_token||!data.refresh_token||
     !Number.isFinite(data.expires_in)||data.expires_in<=0||expected&&data.user.id!==expected)
    throw error(401,"会话无效。")
  return {uid:data.user.id,access:data.access_token,refresh:data.refresh_token,expires:Date.now()+data.expires_in*1000}
}
async function revoke(old){
  if(old)await request("/auth/v1/logout?scope=local",{},old.access).catch(()=>{})
}
export async function signIn(account,password){
  if(!cfg||lost||session||!/^[0-9]{2}$/.test(account)||!/^[0-9]{2}$/.test(password))
    throw error(400,"请填写两位数字。")
  const candidate=parse(await request("/functions/v1/bade-admin-login",{account,password}))
  try{
    // Check the same authorized RPC used for subsequent management operations.
    const me=await request("/rest/v1/rpc/bade_rpc",{op:"me",p:{}},candidate.access)
    if(lost||me?.kind!=="admin")throw error(403,"没有管理权限。")
    session=candidate
    user=me
  }catch(e){
    await revoke(candidate)
    throw e
  }
}
export function forget(){lost=true;session=null;user=null}
function exit(){
  forget()
  document.querySelector("#panel")?.close()
  document.body.replaceChildren()
  location.replace(location.pathname)
}
export async function signOut(){
  const old=session
  forget()
  document.body.replaceChildren()
  try{await revoke(old)}finally{exit()}
}
async function access(){
  if(lost||!session)throw error(401,"请登录。")
  if(session.expires<Date.now()+60000){
    if(!renewing){
      const old=session
      renewing=request("/auth/v1/token?grant_type=refresh_token",{refresh_token:old.refresh})
        .then(data=>{
          const next=parse(data,old.uid)
          if(lost||session!==old)throw error(401,"请重新登录。")
          session=next
        }).catch(e=>{if([400,401,403].includes(e.status))exit();throw e})
        .finally(()=>{renewing=null})
    }
    await renewing
  }
  if(lost||!session)throw error(401,"请登录。")
  return session.access
}
export async function rpc(op,p={}){
  try{
    const data=await request("/rest/v1/rpc/bade_rpc",{op,p},await access())
    if(lost)throw error(401,"请重新登录。")
    return data
  }catch(e){
    if(!lost&&[401,403].includes(e.status))exit()
    throw e
  }
}
