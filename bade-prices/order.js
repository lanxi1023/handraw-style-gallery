import {getMenu,submitOrder} from "./public-order.js?v=manual-4"
import {$,esc,price,icon,brand,pastry,meta,choice,empty,toast,openPanel,closePanel} from "./common.js?v=pastries-5"

const main=$("#main")
const panel=$("#panel")
let shops=[],products=[],selected=new Map(),onlySelected=false,busy=false,lastRequest
let nextManualId=-1
const total=()=>Array.from(selected.values()).reduce((n,i)=>n+(i.qty||0),0)
const currentShop=()=>shops.find(s=>s.id===Number($("#shop").value))
$("#top").innerHTML=`<div class="order-wrap topbar">${brand}<span class="badge amber">门店报单</span></div>`
async function load(){
  const prev=$("#shop")?.value, author=$("#author")?.value||""
  try{
    const menu=await getMenu()
    // New catalogue entries have increasing IDs. Price edits keep their place.
    products=[...menu.products].sort((a,b)=>b.id-a.id)
    shops=menu.shops
    const removed=[]
    for(const [id,item] of selected){
      if(item.p.manual)continue
      const p=products.find(p=>p.id===id)
      if(p)item.p=p
      else{removed.push(item.p.name);selected.delete(id)}
    }
    onlySelected=false
    main.className="order-wrap"
    main.innerHTML=`<section class="order-title"><div><h1>价格牌报单</h1><p>选门店，勾产品，再核对张数</p></div><img src="./bakery.svg" alt=""></section>
      <div class="card who">
        <label>所在门店<select id="shop" required>
          <option value="">请选择门店</option>${shops.map(s=>choice(s.id,s.name,prev)).join("")}
        </select></label>
        <label>提交人<input id="author" maxlength="32" value="${esc(author)}" autocomplete="off" placeholder="填写姓名或称呼" required></label>
      </div>
      ${removed.length?`<p class="warning">这些产品已停用，已从报单移除：${removed.map(esc).join("、")}</p>`:""}
      <div class="order-filter flex">
        <label class="search">${icon("search")}<input type="search" id="search" placeholder="搜索产品、规格或货号" aria-label="搜索产品"></label>
        <button id="only" aria-pressed="false">已选 0</button>
      </div>
      <button id="manual-add" ${shops.length?"":"disabled"}><span>找不到产品？</span><b>${icon("plus",17)}手动添加</b></button>
      <section id="choices" aria-label="产品清单"></section>
      <div class="tray"><div class="order-wrap between">
        <div id="stats" aria-live="polite"></div>
        <button class="primary" id="review">核对报单 ${icon("arrow")}</button>
      </div></div>`
    $("#search").oninput=list
    $("#manual-add").onclick=()=>manualEditor()
    $("#shop").onchange=$("#author").oninput=()=>{$("#toast").hidden=true}
    $("#only").onclick=()=>{
      onlySelected=!onlySelected
      $("#only").setAttribute("aria-pressed",onlySelected)
      $("#search").value=""
      list()
    }
    $("#review").onclick=review
    list()
    return true
  }catch(error){
    if($("#shop"))toast(error.message,true)
    else{
      main.innerHTML=empty("加载失败",error.message,'<button id="retry">重新加载</button>')
      $("#retry").onclick=load
    }
    return false
  }
}
function stats(){
  $("#stats").innerHTML=`已选 <b>${selected.size}</b> 款 <span>·</span> 共 <b>${total()}</b> 张`
  $("#only").textContent="已选 "+selected.size
  $("#review").disabled=!selected.size
}
function controls(id){
  const item=selected.get(id)
  if(!item)return ""
  const name=esc(item.p.name)
  return `<div class="config">
    <div class="directions" role="group" aria-label="${name}方向">
      ${["横版","竖版"].map((d,k)=>`<button data-side="${d}" aria-pressed="${item.direction===d}">${icon(k?"v":"h",17)}${d}</button>`).join("")}
    </div>
    <div class="qty">
      <button data-delta="-1" aria-label="减少一张" ${item.qty<=1?"disabled":""}>${icon("minus",16)}</button>
      <input aria-label="${name}数量" type="text" inputmode="numeric" maxlength="3" value="${item.qty||""}">
      <button data-delta="1" aria-label="增加一张" ${item.qty>=999?"disabled":""}>${icon("plus",16)}</button>
    </div></div>`
}
function card(p){
  const checked=selected.has(p.id)
  return `<article data-id="${p.id}" class="card select-item ${checked?"chosen":""}">
    <label><input type="checkbox" ${checked?"checked":""} aria-label="${esc(p.name+" "+p.spec)}">
      ${pastry(p)}<span class="grow"><b>${esc(p.name)}</b><small>${meta(p)}</small></span>
      <b class="price">${price(p.cents)}</b>
    </label><div class="options">${controls(p.id)}</div></article>`
}
function manualCard({p,direction,qty}){
  return `<article data-id="${p.id}" class="card manual-line">
    <button class="manual-edit" data-manual="edit" aria-label="编辑 ${esc(p.name)}">
      ${pastry(p)}
      <span class="grow"><b>${esc(p.name)}</b><small><span class="manual-tag">手填</span> ${direction} × ${qty}</small></span>
      <b class="price">${price(p.cents)}</b>${icon("edit",16)}
    </button>
    <button class="icon" data-manual="remove" aria-label="移除 ${esc(p.name)}">${icon("close",18)}</button>
    </article>`
}
function manualEditor(id){
  const before=selected.get(id)
  let direction=before?.direction||""
  const name=before?.p.name??$("#search").value.trim().slice(0,80)
  openPanel(before?"修改手填产品":"手动添加产品",`<form id="manual-form" novalidate>
    <div class="pad form">
      <label>品名<input id="manual-name" autocomplete="off" maxlength="80" required placeholder="填写产品名称" value="${esc(name)}"></label>
      <label>价格（元）<input id="manual-price" inputmode="decimal" autocomplete="off" required placeholder="例如 12.50" value="${before?(before.p.cents/100).toFixed(2):""}"></label>
      <div class="manual-config">
        <div><b>方向</b><div class="directions" role="group" aria-label="手填产品方向">
          ${["横版","竖版"].map((d,k)=>`<button type="button" data-side="${d}" aria-pressed="${direction===d}">${icon(k?"v":"h",16)}${d}</button>`).join("")}
        </div></div>
        <div><b>数量（张）</b><div class="qty">
          <button type="button" aria-label="减少一张" data-step="-1">${icon("minus",16)}</button>
          <input type="text" id="manual-qty" aria-label="手填数量" inputmode="numeric" maxlength="3" value="${before?.qty??1}">
          <button type="button" aria-label="增加一张" data-step="1">${icon("plus",16)}</button>
        </div></div>
      </div>
      <small>仅用于这次报单，请核对品名和价格。</small>
    </div>
    <div class="panel-bottom"><p class="warning" role="alert" hidden></p>
      <div class="flex"><button type="button" data-close>取消</button>
      <button class="primary grow" id="manual-save">${before?"保存修改":"加入本单"}</button></div>
    </div></form>`)
  const form=$("#manual-form"),title=$("#manual-name"),amount=$("#manual-price"),count=$("#manual-qty")
  const sides=[...form.querySelectorAll("[data-side]")]
  for(const b of sides)b.onclick=()=>{
    direction=b.dataset.side
    for(const other of sides)other.setAttribute("aria-pressed",other===b)
  }
  function sync(){
    count.previousElementSibling.disabled=Number(count.value)<=1
    count.nextElementSibling.disabled=Number(count.value)>=999
  }
  for(const b of form.querySelectorAll("[data-step]"))b.onclick=()=>{
    count.value=Math.min(999,Math.max(1,(Number(count.value)||0)+Number(b.dataset.step)))
    sync()
  }
  count.oninput=sync
  sync()
  function warn(target,text){
    const box=$(".warning",form)
    box.hidden=false
    box.textContent=text
    target.focus()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const name=title.value.trim(),money=amount.value.trim().replace(/[，。．,]/g,".")
    if(!name||name.length>80||/[\x00-\x1f\x7f]/.test(name))return warn(title,"请填写 1 至 80 字的品名。")
    if(!/^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(money))return warn(amount,"请填写价格，最多 6 位整数、2 位小数。")
    const [yuan,fen=""]=money.split("."),cents=Number(yuan)*100+Number(fen.padEnd(2,"0"))
    if(!direction)return warn(sides[0],"请选择横版或竖版。")
    if(!/^[1-9]\d{0,2}$/.test(count.value))return warn(count,"数量请填 1 至 999 的整数。")
    const qty=Number(count.value)
    if(total()-(before?.qty||0)+qty>2000)return warn(count,"每单最多 2,000 张，请分单。")
    for(const [key,item] of selected){
      if(key!==id&&item.p.manual&&item.p.name===name&&item.p.cents===cents&&item.direction===direction)
        return warn(title,"本单已有相同品名、价格和方向的手填产品，请修改原条目的数量。")
    }
    const key=id??nextManualId--
    selected.set(key,{p:{id:key,manual:true,name,cents},direction,qty})
    closePanel()
    $("#search").value=""
    list()
    $('article[data-id="'+key+'"]').scrollIntoView({block:"nearest"})
    toast(before?"已更新手填产品":"已加入本单，可继续添加")
  }
}
function list(){
  const q=$("#search").value.trim().toLowerCase()
  const manual=[...selected.values()].filter(({p})=>p.manual&&p.name.toLowerCase().includes(q))
  const found=products.filter(p=>(!onlySelected||selected.has(p.id))&&[p.name,p.sku,p.spec].join(" ").toLowerCase().includes(q))
  $("#choices").innerHTML=!shops.length?empty("没有可选门店","请联系管理员启用门店。"):
    manual.map(manualCard).join("")+found.map(card).join("")||
      empty(onlySelected?"暂无匹配的已选产品":"未找到产品",onlySelected?"点击“已选”返回全部产品。":"可以点击上方“手动添加”，填写品名和价格。")
  stats()
}
main.addEventListener("change",e=>{
  const input=e.target, row=input.closest("article")
  if(!row||input.type!=="checkbox")return
  const id=Number(row.dataset.id)
  if(input.checked)selected.set(id,{p:products.find(p=>p.id===id),direction:"",qty:1})
  else selected.delete(id)
  if(onlySelected){list();return}
  row.classList.toggle("chosen",input.checked)
  $(".options",row).innerHTML=controls(id)
  stats()
})
main.addEventListener("input",e=>{
  const qty=e.target.closest(".qty input")
  if(!qty)return
  const item=selected.get(Number(qty.closest("article").dataset.id))
  qty.value=qty.value.replace(/\D/g,"").slice(0,3)
  item.qty=Number(qty.value)
  qty.previousElementSibling.disabled=item.qty<=1
  qty.nextElementSibling.disabled=item.qty>=999
  stats()
})
main.addEventListener("click",e=>{
  const action=e.target.closest("[data-manual]")
  if(action){
    const key=Number(action.closest("article").dataset.id)
    if(action.dataset.manual==="edit")return manualEditor(key)
    selected.delete(key)
    list()
    return toast("已从本单移除")
  }
  const btn=e.target.closest(".config button")
  if(!btn)return
  const row=btn.closest("article"),id=Number(row.dataset.id),item=selected.get(id)
  if(btn.dataset.side){
    item.direction=btn.dataset.side
    for(const b of row.querySelectorAll("[data-side]"))b.setAttribute("aria-pressed",b===btn)
  }else{
    item.qty=Math.min(999,Math.max(1,item.qty+Number(btn.dataset.delta)))
    const q=$(".qty input",row)
    q.value=item.qty
    q.previousElementSibling.disabled=item.qty<=1
    q.nextElementSibling.disabled=item.qty>=999
  }
  stats()
})
function focusError(target,msg){
  toast(msg,true)
  target.focus({preventScroll:true})
  target.scrollIntoView({block:"center"})
}
function review(){
  const shop=currentShop(), author=$("#author").value.trim()
  if(!shop)return focusError($("#shop"),"请先选择所在门店。")
  if(!author)return focusError($("#author"),"请填写提交人姓名。")
  const items=[]
  for(const [id,{p,direction,qty}] of selected){
    if(!direction||!qty){
      $("#search").value=""
      list()
      const row=$('article[data-id="'+id+'"]')
      return focusError($(direction?".qty input":"[data-side]",row),p.name+(direction?"的数量请填 1 至 999。":"还没有选横版或竖版。"))
    }
    items.push(p.manual?{name:p.name,cents:p.cents,direction,qty}:{id,version:p.version,direction,qty})
  }
  if(total()>2000)return toast("每单最多 2,000 张，请核对数量或分单。",true)
  const body={shop_id:shop.id,shop_version:shop.version,author,items}
  const key=JSON.stringify(body)
  if(lastRequest?.key!==key)lastRequest={key,token:crypto.randomUUID()}
  openPanel("核对报单",`<div class="pad">
    <h3>${esc(shop.name)} · ${esc(author)}</h3>
    <p class="muted">请核实门店与提交人 · 共 ${items.length} 款，${total()} 张</p>
    <div class="lines">${Array.from(selected.values()).map(({p,direction,qty})=>`<div class="detail-line">
      <span><b>${esc(p.name)}</b><small>${p.manual?"门店手填":meta(p)} · ${price(p.cents)}</small></span>
      <strong>${direction} × ${qty}</strong></div>`).join("")}</div>
    </div><div class="panel-bottom"><p class="warning" hidden></p>
    <div class="flex"><button data-close>返回修改</button><button id="send" class="primary grow">确认提交</button></div></div>`)
  $("#send").onclick=()=>send({...body,token:lastRequest.token},shop.name)
}
panel.addEventListener("cancel",e=>{if(busy)e.preventDefault()})
async function send(body,shop){
  if(busy)return
  busy=true
  const btn=$("#send")
  btn.disabled=true
  btn.textContent="提交中…"
  const locked=panel.querySelectorAll("[data-close]")
  for(const b of locked)b.disabled=true
  panel.dataset.busy="1"
  try{
    const result=await submitOrder(body)
    busy=false
    delete panel.dataset.busy
    closePanel()
    main.innerHTML=`<section class="card success">
      <i class="check">${icon("ok",34)}</i><h1>报单已提交</h1>
      <p>${esc(shop)} · ${esc(body.author)}</p>
      <strong>${selected.size} 款产品，${total()} 张价格牌</strong>
      <p>${esc(result.number)}<br>${esc(result.created)}</p>
      <p class="muted">请保存单号，修改或撤销请联系总部。</p><button class="primary" id="again">再报一单</button>
      </section>`
    window.scrollTo(0,0)
    selected.clear()
    lastRequest=null
    $("#again").onclick=load
  }catch(error){
    const alert=$(".warning",panel)
    alert.hidden=false
    alert.textContent=error.message
    btn.disabled=false
    if(error.status===409){
      btn.textContent="更新列表"
      btn.onclick=async()=>{closePanel();if(await load())toast("请核对最新产品和价格后再提交。")}
    }else if(error.status===429){
      btn.textContent="稍后重试"
    }else btn.textContent="重试提交"
  }finally{
    busy=false
    for(const b of locked)b.disabled=false
    delete panel.dataset.busy
  }
}
load()
