import {readConfig} from "./config.js"

// This module never imports Auth, reads session storage, or attaches an admin JWT.
let config
const positive=n=>Number.isSafeInteger(n)&&n>0
const fields=(obj,keys)=>obj!==null && typeof obj==="object" &&
  Object.keys(obj).sort().join(",")===keys
function issue(status,message){
  const e=new Error(message)
  e.status=status
  return e
}
async function post(name,body){
  if(!config){
    try{config=await readConfig()}catch{throw issue(503,"报单配置不可用，请联系总部。")}
    if(!config)throw issue(503,"报单尚未开放，请联系总部。")
  }
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),25000)
  try{
    const response=await fetch(config.url+"/rest/v1/rpc/"+name,{
      method:"POST",body:JSON.stringify(body),
      headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
      redirect:"error",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",
      signal:controller.signal
    })
    if(!response.ok){
      const messages={
        400:"请检查品名、价格、方向、提交人和数量。",
        401:"报单配置不可用，请联系总部。",
        403:"报单入口暂不可用，请联系总部。",
        404:"报单服务尚未开通，请联系总部。",
        409:"门店或产品资料有变化，请更新列表、重新核对价格后再提交。",
        413:"报单过大，请减少产品或数量后再试。",
        429:"报单过于频繁，请稍后在此页重试。若刚刚报过，请先联系总部核实。",
        503:"报单暂时关闭，请联系总部。"
      }
      throw issue(response.status,messages[response.status]||"服务暂时不可用，请稍后重试。")
    }
    return await response.json()
  }catch(e){
    if(e.status)throw e
    throw issue(0,name==="bade_link_menu"?"暂时无法加载产品，请检查网络后重试。":
      "未收到回执，订单可能已保存。请在本页重试，或联系总部核对，请勿重新填单。")
  }finally{clearTimeout(timer)}
}
export async function getMenu(){
  const data=await post("bade_link_menu",{})
  if(!fields(data,"products,shops")||!Array.isArray(data.shops)||!Array.isArray(data.products)||
    !data.shops.every(s=>fields(s,"id,name,version")&&positive(s.id)&&positive(s.version)&&typeof s.name==="string")||
    !data.products.every(p=>fields(p,"cents,id,name,sku,spec,version")&&positive(p.id)&&positive(p.version)&&
      Number.isSafeInteger(p.cents)&&p.cents>=0&&[p.name,p.sku,p.spec].every(v=>typeof v==="string")))
    throw issue(500,"目录格式不正确，请联系总部。")
  return data
}
export async function submitOrder({token,shop_id,shop_version,author,items}){
  const p={token,shop_id,shop_version,author,
    items:items.map(({id,version,name,cents,qty,direction})=>id===undefined
      ?{name,cents,qty,direction}:{id,version,qty,direction})}
  const data=await post("bade_link_submit",{p})
  if(!fields(data,"created,number")||!/^BD\d{8}-\d{4,}$/.test(data.number)||
     !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(data.created))
    throw issue(500,"回执异常，请联系总部核对后再报。")
  return data
}
