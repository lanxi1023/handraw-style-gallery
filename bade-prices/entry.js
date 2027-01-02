import {brand, $, esc, icon} from "./common.js"
import {configure,complete,signIn,signOut} from "./auth.js"

const used=new URLSearchParams(location.search)
const code=used.get("code")
const refused=used.has("error")||location.hash.includes("error=")||location.hash.includes("access_token=")
if(location.search||refused)history.replaceState({}, "", location.pathname)

function screen(title,text,button,action){
  $("#top").innerHTML=`<div class="order-wrap topbar">${brand}<strong class="badge amber">管理后台</strong></div>`
  $("#main").className="gate order-wrap"
  $("#main").innerHTML=`<section class="card"><img src="./bakery.svg" alt=""><h1>${esc(title)}</h1>
  <p>${esc(text)}</p><button id="go" class="primary">${esc(button)} ${icon("arrow")}</button>
  <p class="muted" id="info" role="status"></p></section>`
  $("#go").onclick=async e=>{
    e.target.closest("button").disabled=true
    try{await action()}catch{
      $("#info").textContent="登录未完成，请在独立浏览器中允许会话存储后重试。"
      $("#go").disabled=false
    }
  }
}
async function start(){
  let configured=false
  try{
    configured=await configure()
    if(!configured)return screen("等待连接共享数据库","站点尚未填写 Supabase 公开配置。当前不会发送报单，也不会读取本机数据。","重新检查",()=>location.reload())
    if(refused)throw new Error("授权未完成，请重试。")
    if(!code)return screen("管理员登录","这里仅供总部查看报单和维护资料。请使用已绑定管理权限的 GitHub 账号。","使用 GitHub 登录",signIn)
    await complete(code)
    await import("./admin.js")
  }catch(e){
    if(e.status===403)return screen("没有管理权限","该账号没有已启用的管理员身份。门店报单请使用门店专用链接。","退出并返回",signOut)
    screen(configured?"登录未完成":"站点配置未就绪", e instanceof SyntaxError||e instanceof TypeError?"请检查配置文件、网络和浏览器后重试。":e.message,"返回入口",()=>location.reload())
  }
}
document.addEventListener("click",async e=>{
  const button=e.target.closest("#logout")
  if(!button)return
  button.disabled=true
  try{await signOut()}catch{/* local session is cleared even if the server is unavailable */}
})
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()})
start()
