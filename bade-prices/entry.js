import {brand,$} from "./common.js?v=pastries-5"
import {configure,signIn,signOut,forget} from "./auth.js"

// Retire any stale callback parameters. Do not exchange codes on this page.
if(location.search||location.hash)history.replaceState({},"",location.pathname)
const main=$("#main")
async function start(){
  $("#top").innerHTML='<div class="order-wrap topbar">'+brand+'<strong class="badge amber">管理后台</strong></div>'
  main.className="gate order-wrap"
  let ready=false
  try{ready=await configure()}catch{/* configuration is required */}
  if(!ready){
    main.innerHTML='<section class="card"><h1>后台尚未就绪</h1><p>请核对站点配置后重新打开本页。</p></section>'
    return
  }
  main.innerHTML='<section class="card sign-in">'+
    '<form aria-label="管理员登录" id="login" method="post" autocomplete="off">'+
      '<label for="account">账号</label>'+
      '<input id="account" type="text" inputmode="numeric" pattern="[0-9]{2}" autocomplete="off" maxlength="2" required placeholder="请输入两位数字账号" spellcheck="false">'+
      '<label for="pin">密码</label>'+
      '<input id="pin" type="password" inputmode="numeric" pattern="[0-9]{2}" autocomplete="off" maxlength="2" required placeholder="请输入两位数字密码">'+
      '<span id="info" role="status" aria-live="polite" hidden></span>'+
      '<button id="go" type="submit" class="primary">登录</button>'+
    '</form></section>'
  $("#login").onsubmit=async event=>{
    event.preventDefault()
    const go=$("#go"),info=$("#info"),pin=$("#pin")
    if(go.disabled)return
    go.disabled=true
    info.hidden=true
    try{
      const pending=signIn($("#account").value,pin.value)
      pin.value=""
      await pending
    }catch(e){
      info.textContent=e.status===429?"请求频繁，请稍后再试。":
        [400,401,403].includes(e.status)?"账号或密码有误，或没有管理权限。":"登录服务暂不可用，请稍后再试。"
      info.hidden=false
      go.disabled=false
      pin.focus()
      return
    }
    try{await import("./admin.js?v=pastries-5")}catch{await signOut()}
  }
}
document.addEventListener("click",async event=>{
  const button=event.target.closest("#logout")
  if(!button||button.disabled)return
  button.disabled=true
  await signOut()
})
window.addEventListener("pagehide",()=>{forget();document.body.replaceChildren()})
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()})
start()
