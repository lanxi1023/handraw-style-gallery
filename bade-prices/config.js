export function validate(c) {
  if(!c || Object.keys(c).sort().join(",")!=="publishableKey,url" ||
     typeof c.url!=="string" || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(c.url) ||
     typeof c.publishableKey!=="string" || !/^sb_publishable_[A-Za-z0-9_-]{15,160}$/.test(c.publishableKey))
    throw new Error("请检查 public-config.json，只填写项目 HTTPS 地址和公开的 Publishable key。")
  return c
}
export async function readConfig(){
  if(window.top!==window.self || !window.isSecureContext || !crypto.subtle || !crypto.randomUUID)
    throw new Error("请在支持 HTTPS 的新版独立浏览器中打开，或使用本机预览地址。")
  const res=await fetch("./public-config.json",{cache:"no-store",credentials:"omit",redirect:"error"})
  if(!res.ok)throw new Error("找不到站点配置。请核对发布目录。")
  const config=await res.json()
  if(config.url==="" && config.publishableKey==="")return false
  return validate(config)
}
