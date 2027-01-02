export const $ = (selector, root=document) => root.querySelector(selector)
export const esc = value => String(value ?? "").replace(/[&<>"']/g, ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))
export const price = cents => '¥'+(cents/100).toFixed(2)
export const stamp = dt => esc(dt?.slice(0,16))
export const fmtDate = day => {
  const when = new Date(day+"T12:00:00")
  return when.getFullYear()+"年"+(when.getMonth()+1)+"月"+when.getDate()+"日  周"+"日一二三四五六"[when.getDay()]
}
const paths = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  orders:'<rect x="5" y="4" width="14" height="17" rx="2"/><rect fill="var(--paper)" x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 5h5"/>',
  box:'<path d="M3 7 12 2l9 5v10l-9 5-9-5zm0 0 9 5 9-5M12 22V12m-4.5-7.5 9 5"/>',
  store:'<path d="M4 11v9h16v-9M4 4h16l2 6q-2 4-5 0-2 4-5 0-2 4-5 0-2 4-5 0zM9 20v-5h6v5"/>',
  phone:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18.5h2"/>',
  down:'<path d="m6 9 6 6 6-6"/>', right:'<path d="m9 6 6 6-6 6"/>',left:'<path d="m15 6-6 6 6 6"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>', sort:'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  date:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  reload:'<path d="M20 10a8.5 8.5 0 1 0-.5 6M20 4v6h-6"/>',
  export:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>',
  upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>',
  search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  h:'<rect x="2" y="5.5" width="20" height="13" rx="2"/>',v:'<rect x="5.5" y="2" width="13" height="20" rx="2"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',ok:'<path d="m4 12 5 5L20 6"/>',
  edit:'<path d="M4 16 17 3l4 4L8 20l-5 1zm10-10 4 4"/>',
  tag:'<path d="M3 4v8l9 9 9-9-9-9H4z"/><circle cx="8" cy="8" r="1"/>',
  external:'<path d="M6 18 18 6M7 6h11v11"/>',
  time:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
}
export const icon = (name,size=18)=>`<svg aria-hidden="true" class="ico i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
export const brand = `<div class="brand"><img alt="" width="42" height="42" src="./brand.png"><div>巴德船长·价格牌工作台</div></div>`
export const meta = (p)=>[p.sku,p.spec].filter(Boolean).map(esc).join(" · ")
// Pure decoration. Each page draws a fresh assortment, with no product data saved.
const pastryCount=18
const decorations=new WeakMap()
let tray=[],lastPastry
function shuffle(items){
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    const temp=items[i]
    items[i]=items[j]
    items[j]=temp
  }
  return items
}
function refillTray(){
  // Even a three-row menu gets a cake, a donut and a different small pastry.
  const pick=pool=>pool[Math.floor(Math.random()*pool.length)]
  const first=shuffle([pick([2,4,10,12,14]),pick([9,15]),pick([0,1,3,5,6,7,8,11,13,16,17])])
  if(first[0]===lastPastry)first.reverse()
  const rest=Array.from({length:pastryCount},(_,i)=>i).filter(i=>!first.includes(i))
  return first.concat(shuffle(rest))
}
export function pastry(p) {
  if(!decorations.has(p)){
    if(!tray.length)tray=refillTray()
    lastPastry=tray.shift()
    decorations.set(p,lastPastry)
  }
  const i=decorations.get(p)
  return `<span aria-hidden="true" class="pastry" style="background-size:${pastryCount*100}% 100%;background-position:${100*i/(pastryCount-1)}% center"></span>`
}
export const choice = (value, text, selected) => `<option value="${esc(value)}" ${String(value)===String(selected)?"selected":""}>${esc(text)}</option>`
export const empty=(title, sub="", extra="")=>`<div class="empty">${icon("orders",32)}<strong>${esc(title)}</strong><p>${esc(sub)}</p>${extra}</div>`
let timer
export function toast(message, error=false) {
  const node = $("#toast")
  node.textContent=message
  node.className=error?"error":""
  node.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>node.hidden=true,error?5400:2600)
}
export function openPanel(title,html,cls=""){
  const panel=$("#panel")
  panel.className=cls
  panel.innerHTML=`<header><h2 id="panel-title">${esc(title)}</h2><button type="button" class="icon" aria-label="关闭" data-close>${icon("close",22)}</button></header>`+html
  if(!panel.open)panel.showModal()
  panel.scrollTop=0
  $("[data-close]",panel).focus({preventScroll:true})
}
export const closePanel = ()=>{if(!$("#panel").dataset.busy)$("#panel").close()}
document.addEventListener("click",e=>{
  if(e.target.closest("[data-close]")) closePanel()
  if(e.target===$("#panel")){
    const box=e.target.getBoundingClientRect()
    if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom) closePanel()
  }
})


