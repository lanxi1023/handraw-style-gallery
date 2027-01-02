import {workbook} from "./excel.js"
import {api} from "./business.js"
import {user} from "./auth.js"
import {$,esc,price,fmtDate,icon,brand,pastry,choice,empty,toast,openPanel,closePanel} from "./common.js"

const routes = { daily:["grid","报单看板"], history:["orders","订单记录"], products:["box","产品管理"], shops:["store","门店管理"] }
const main = $("#main")
const resetFilters = () => ({date:"",store:"",stage:"",q:""})
let filters=resetFilters(), date="", page, catalog, data, sequence=0
let tab="products", pending=false, ascending=false, query="", managementQuery="", enabled=""
const nav=()=>Object.hasOwn(routes,location.hash.slice(1)) ? location.hash.slice(1) : "daily"
const match=(text,...fields)=>fields.join(" ").toLowerCase().includes(text.trim().toLowerCase())
const badge=(text,kind="")=>`<span class="badge ${kind}">${esc(text)}</span>`
const status=s=>badge(s,s==="待处理"?"amber":s==="已作废"?"":"green")
const shopBadge=s=>s==="普通版"?"":badge(s,"amber")
const label=(p,sub)=>`<span class="product">${pastry(p)}<span><b>${esc(p.name)}</b><small>${esc(sub)}</small></span></span>`
const search=(id,placeholder,value)=>`<label class="search">${icon("search",17)}<input type="search" id="${id}" placeholder="${placeholder}" aria-label="${placeholder}" maxlength="80" value="${esc(value)}"></label>`
const exportBtn=(text="导出 Excel")=>`<button class="primary" id="export" ${data.orders.some(o=>o.stage!=="已作废")?"":"disabled"}>${icon("export")}${text}</button>`
const activeOrders=()=>data.orders.filter(o=>o.stage!=="已作废")
function shell(){
  $("#top").innerHTML=`<div class="wrap topbar">
    ${brand}
    <nav aria-label="工作台导航">${Object.entries(routes).map(([key,[sym,title]])=>
      `<a href="#${key}" ${page===key?'aria-current="page"':""}>${icon(sym,17)}${title}</a>`).join("")}</nav>
    <div class="flex tools">
    <button id="logout" class="link">退出</button>
    <a class="btn" href="./order.html" target="_blank" rel="noopener noreferrer">${icon("phone",18)}门店报单${icon("external",15)}</a>
    </div>
  </div>`
}
async function load(refresh=false){
  const id=++sequence
  page=nav()
  shell()
  main.className="wrap"
  main.setAttribute("aria-busy","true")
  try{
    const cat = await api("catalog")
    if(id!==sequence)return
    const result=page==="daily"?await api("daily",{date:date||cat.today}):page==="history"?await api("history",filters):null
    if(id!==sequence)return
    catalog=cat
    data=result
    if(page==="daily"){
      date=data.date
      dashboard()
    }else if(page==="history") historyView()
    else management()
    main.insertAdjacentHTML("beforeend",`<footer>巴德船长 · 价格牌工作台　/　管理员 ${esc(user.name)}　/　北京时间</footer>`)
    if(refresh)toast("数据已刷新")
  }catch(error){
    if(id===sequence){
      console.error(error)
      main.innerHTML=empty("读取失败",error.message,'<button id="refresh">重新加载</button>')
    }
  }finally{if(id===sequence)main.removeAttribute("aria-busy")}
}
function dashboard(){
  const r=data.report
  const open=catalog.shops.filter(s=>s.active||r.shops.some(x=>x.id===s.id))
  const metric=(sym,title,number,unit,cls="")=>`<div class="metric ${cls}"><div>${icon(sym,18)}${title}</div><strong>${number}</strong>${unit}</div>`
  main.innerHTML=`<div class="headline">
    <h1>每日汇总</h1>
    <div class="day-control flex">
      <div class="picker">
        <button class="icon" data-offset="-1" aria-label="前一天">${icon("left")}</button>
        <label>${icon("date",17)}${fmtDate(date)}<input type="date" id="date" aria-label="汇总日期" value="${date}"></label>
        <button class="icon" data-offset="1" aria-label="后一天">${icon("right")}</button>
      </div>
      <button id="today" class="link">今天</button>
    </div>
    <div class="flex actions"><button id="refresh" aria-label="刷新">${icon("reload")}<span>刷新</span></button>${exportBtn("导出当日 Excel")}</div>
  </div>
  <section class="card banner" aria-label="当日概览">
    <div class="numbers">
      ${metric("tag","价格牌总数",r.qty,"张","total")}
      ${metric("h","横版",r.h,"张","horizontal")}
      ${metric("v","竖版",r.v,"张","vertical")}
      ${metric("box","需求产品",r.products.length,"款")}
      ${metric("orders","收到订单",r.orders,"单")}
    </div>
    <img src="./bakery.svg" alt="">
  </section>
  ${activeOrders().some(o=>o.account==="免登录·未核验")?'<p class="source-note">包含免登录报单，姓名和门店由提交人填写。出图前请核实异常数量和重复订单。</p>':""}
  <div class="board">
    <section class="card data">
      <div class="bar">
        <div class="switch">
          <button data-tab="products" aria-pressed="${tab==="products"}">${icon("box",16)}产品汇总</button>
          <button data-tab="shops" aria-pressed="${tab==="shops"}">${icon("store",16)}逐店明细</button>
        </div>
        ${search("find",tab==="products"?"搜索产品、货号":"搜索门店",query)}
      </div>
      <div id="results"></div>
    </section>
    <aside class="card" id="progress"></aside>
  </div>`
  $("#date").onchange=e=>{if(e.target.value){date=e.target.value;load()}}
  $("#find").oninput=e=>{query=e.target.value; summary()}
  summary()
  const missing=open.filter(s=>!r.shops.some(x=>x.id===s.id))
  const pct=open.length?Math.round(100*r.shops.length/open.length):0
  $("#progress").innerHTML=`<div class="between"><h2>${icon("store",20)}门店报单进度</h2><span><b>${r.shops.length}</b> / ${open.length} 家</span></div>
    <div class="track" aria-label="已报 ${pct}%"><div style="width:${pct}%"></div></div>
    <div class="progress-tabs">
      <button data-pending="0" aria-pressed="${!pending}">已报单 <b>${r.shops.length}</b></button>
      <button data-pending="1" aria-pressed="${pending}">未报单 <b>${missing.length}</b></button>
    </div>
    <div class="shoplist">${(pending?missing:r.shops).map(s=>pending?
      `<div class="storeline">${icon("time",16)}<span>${esc(s.name)}</span><small>未报单</small></div>`:
      `<button class="storeline" data-shop="${s.id}"><i class="check">${icon("ok",12)}</i><span>${esc(s.name)}</span><b>${s.qty} 张</b>${icon("right",15)}</button>`).join("") ||
      `<p class="tip">${pending?"没有待报门店":"当日还没有有效订单"}</p>`}</div>
    <button class="link all-orders" id="day-orders">查看当日订单 ${icon("arrow",16)}</button>`
}
function summary(){
  const products=tab==="products", r=data.report
  const list=r[tab].filter(p=>match(query,p.name,p.sku,p.spec))
  if(ascending)list.reverse()
  if(!list.length){
    const setup=!catalog.products.some(p=>p.active)
    const action=setup?'<a href="#products" class="btn">维护产品</a>':data.latest&&data.latest!==date?`<button id="latest">查看最近报单日 · ${data.latest}</button>`:""
    $("#results").innerHTML=query?empty("没有匹配的记录","请换一个关键词。"):empty("当日暂无有效订单",setup?"先添加或导入产品，再打开门店报单。":"门店提交后，汇总会在这里显示。",action)
    return
  }
  const total=k=>list.reduce((a,p)=>a+p[k],0)
  $("#results").innerHTML=`<table class="summary">
    <thead><tr><th>${products?"产品名称":"门店名称"}</th><th class="secondary">${products?"货号":"订单数"}</th><th class="secondary">${products?"门店数":"产品数"}</th>
    <th>${icon("h",16)}横版</th><th>${icon("v",16)}竖版</th>
    <th aria-sort="${ascending?"ascending":"descending"}"><button class="link" id="sort">合计${icon("sort",15)}</button></th><th></th></tr></thead>
    <tbody>${list.map(p=>`<tr ${products?`data-sku="${esc(p.sku)}"`:`data-shop="${p.id}"`}>
      <td><button class="rowname">${products?label(p,[p.spec,p.variants>1?"多版本":""].filter(Boolean).join(" · ")):esc(p.name)}</button></td>
      <td class="secondary">${products?esc(p.sku):p.orders}</td><td class="secondary">${products?p.shops:p.skus}</td>
      <td>${p.h}</td><td>${p.v}</td><td class="sum">${p.qty}</td><td>${icon("right",16)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>${query?"筛选小计":"合计"} · ${list.length} ${products?"款":"家"}</td><td class="secondary"></td><td class="secondary"></td><td>${total("h")}</td><td>${total("v")}</td><td>${total("qty")}</td><td></td></tr></tfoot></table>`
}
function breakdown(key, byShop){
  const list=activeOrders().filter(o=>!byShop||o.shop_id===Number(key))
  const title=byShop?list[0].shop:data.report.products.find(p=>p.sku===key).name
  const groups=list.flatMap(o=>o.items.filter(i=>byShop||i.sku===key).map(i=>({o,i})))
  const qty=groups.reduce((n,row)=>n+row.i.qty,0)
  openPanel(title,`<div class="pad"><p class="muted">${date}　·　${byShop?"门店分拣明细":esc(key)}　·　共 ${qty} 张</p>
    <div class="lines">${groups.map(({o,i})=>`<button data-order="${o.id}" class="detail-line">
      <span><b>${esc(byShop?i.name:o.shop)}</b> ${shopBadge(o.style)}
      <small>${esc([byShop?i.sku:i.name,i.spec,price(i.cents)].filter(Boolean).join(" · "))}</small>
      <small>${esc(o.author)} · ${o.created.slice(11,16)} · ${o.number}</small></span>
      <strong>${i.direction} × ${i.qty}</strong>${icon("right",16)}</button>`).join("")}</div></div>`)
}

function historyView(){
  main.innerHTML=`<div class="headline"><h1>订单记录</h1><span class="muted">共 ${data.orders.length} 单</span>
   <div class="flex actions"><button id="refresh">${icon("reload")}刷新</button>${exportBtn("导出筛选结果")}</div></div>
   <section class="card data">
   <form id="filters" class="bar filters">
    <label>日期<input type="date" name="date" aria-label="订单日期" value="${filters.date}"></label>
    <select name="store" aria-label="筛选门店"><option value="">全部门店</option>${catalog.shops.map(s=>choice(s.id,s.name,filters.store)).join("")}</select>
    <select name="stage" aria-label="筛选状态"><option value="">全部状态</option>${catalog.stages.map(s=>choice(s,s,filters.stage)).join("")}</select>
    ${search("q","单号、门店、提交人、产品或货号",filters.q)}
    <button class="primary">查询</button><button type="button" id="reset">重置</button>
   </form>
   ${!data.orders.length?empty("没有符合条件的订单","换个日期或重置筛选条件。"):`<div class="scroll"><table class="history"><thead>
      <tr><th>门店 / 订单号</th><th>提交人</th><th>提交时间</th><th>产品</th><th>数量</th><th>处理状态</th><th></th></tr></thead>
      <tbody>${data.orders.map(o=>`<tr data-order="${o.id}">
        <td><button class="rowname"><span>${esc(o.shop)}<small>${o.number}</small></span></button></td>
        <td>${esc(o.author)}<small>来源 · ${esc(o.account)}</small></td><td>${o.created}</td><td>${o.items.length} 款</td><td><b>${o.qty} 张</b></td><td>${status(o.stage)}</td>
        <td><span class="link">查看 ${icon("right",16)}</span></td></tr>`).join("")}</tbody></table></div>`}</section>
   <p class="tip">免登录订单的门店和姓名由提交人填写。异常需求请向门店核实。查询匹配整单，已作废订单不计入汇总和导出。</p>`
  const form=$("#filters")
  form.onsubmit=e=>{
    e.preventDefault()
    filters={...Object.fromEntries(new FormData(form)),q:$("#q").value.trim()}
    load()
  }
  form.onchange=e=>{if(e.target.id!=="q")form.requestSubmit()}
}
function showOrder(id){
  const o=data.orders.find(o=>o.id===Number(id))
  openPanel("订单详情",`<div class="pad">
    <div class="between"><h3>${esc(o.shop)}</h3>${status(o.stage)}</div>
    <p class="muted">${o.number} · ${esc(o.style)}</p>
    <p>提交人　${esc(o.author)}　${o.created}</p><p class="muted">来源　${esc(o.account)}</p>
    <div class="lines">${o.items.map(i=>`<div class="detail-line">
       <span><b>${esc(i.name)}</b><small>${esc([i.sku,i.spec,price(i.cents)].filter(Boolean).join(" · "))}</small>${i.note?`<small>出图备注 · ${esc(i.note)}</small>`:""}</span>
       <strong>${i.direction} × ${i.qty}</strong></div>`).join("")}</div>
    <p class="bold">合计 ${o.items.length} 款，${o.qty} 张</p></div>
    <form class="panel-bottom" id="update"><label>处理状态<select id="stage">${catalog.stages.map(s=>choice(s,s,o.stage)).join("")}</select></label>
    <p class="warning" hidden></p><button class="primary" disabled>保存状态</button></form>`)
  const form=$("#update"), stage=$("#stage"), submit=$("button",form)
  stage.onchange=()=>{
    submit.disabled=stage.value===o.stage
    const cancel=stage.value==="已作废"
    submit.textContent=cancel?"确认作废此单":"保存状态"
    $(".warning",form).hidden=!cancel
    $(".warning",form).textContent="作废后将从汇总和导出中移除。可在订单记录中恢复。"
  }
  form.onsubmit=e=>{
    e.preventDefault()
    commit(form,"stage",{id:o.id,version:o.version,stage:stage.value},"订单状态已更新")
  }
}
async function commit(form,route,payload,message){
  const submit=$(".primary",form)
  submit.disabled=true
  try{
    await api(route,{},payload)
    closePanel()
    await load()
    toast(message)
  }catch(error){
    const alert=$(".warning",form)
    alert.hidden=false
    alert.textContent=error.message
    submit.disabled=false
  }
}
function management(){
  const isProduct=page==="products", noun=isProduct?"产品":"门店"
  main.innerHTML=`<div class="headline"><h1>${routes[page][1]}</h1>
   <div class="flex actions">${isProduct?`<button id="import">${icon("upload")}导入 CSV</button>`:""}
   <button id="new" class="primary">${icon("plus")}新增${noun}</button></div></div>
   <section class="card data"><div class="bar filters">
     <strong>已启用 ${catalog[page].filter(p=>p.active).length} / ${catalog[page].length} ${isProduct?"款":"家"}</strong>
     ${search("admin-search",isProduct?"搜索货号、名称、规格":"搜索门店",managementQuery)}
     <select aria-label="启用状态" id="enabled">${[["","全部状态"],[1,"已启用"],[0,"已停用"]].map(([v,n])=>choice(v,n,enabled)).join("")}</select>
   </div><div id="managed"></div></section>
   <p class="tip">${isProduct?"每个规格使用独立货号。修改价格或停用产品不会改动历史订单。":"门店风格用于后台分组和表格导出，无需店长选择。第二家专版门店尚待确认。"}</p>`
  $("#admin-search").oninput=e=>{managementQuery=e.target.value;manageRows()}
  $("#enabled").onchange=e=>{enabled=e.target.value;manageRows()}
  manageRows()
}
function manageRows(){
  const isProduct=page==="products"
  const records=catalog[page].filter(p=>(enabled===""||String(p.active)===enabled)&&match(managementQuery,p.name,p.sku,p.spec))
  const titles=isProduct?["产品名称","货号","规格","价格","出图备注"]:["门店名称","出图风格"]
  $("#managed").innerHTML=records.length?`<div class="scroll"><table class="manage"><thead><tr>
    ${titles.map(t=>`<th>${t}</th>`).join("")}<th>状态</th><th>操作</th></tr></thead>
    <tbody>${records.map(p=>`<tr data-edit="${p.id}">
      ${isProduct?`<td>${label(p,"")}</td><td>${esc(p.sku)}</td><td>${esc(p.spec)||"—"}</td><td>${price(p.cents)}</td><td>${esc(p.note)||"—"}</td>`
      :`<td><b>${esc(p.name)}</b></td><td>${esc(p.style)}</td>`}
      <td>${p.active?badge("已启用","green"):badge("已停用")}</td>
      <td><button class="link">${icon("edit",16)}编辑</button></td></tr>`).join("")}</tbody></table></div>`:
    empty("暂无匹配的资料",catalog[page].length?"请检查关键词或状态。":"点击右上角新增，或导入产品 CSV。")
}
function edit(key){
  const kind=page, isProduct=kind==="products"
  const item=catalog[kind].find(p=>p.id===Number(key)) || {active:true}
  const field=(label,name,max,required=false,value=item[name])=>`<label>${label}
    <input name="${name}" value="${esc(value)}" maxlength="${max}" ${required?"required":""} ${name==="price"?'inputmode="decimal"':""}></label>`
  openPanel((key?"编辑":"新增")+(isProduct?"产品":"门店"),`<form class="pad form" id="edit">
    ${isProduct?field("货号","sku",40,true)+field("产品名称","name",80,true)+
      field("规格（选填）","spec",48)+field("价格（元）","price",9,true,key?(item.cents/100).toFixed(2):"")+
      field("出图备注（选填）","note",120):
      field("门店名称","name",40,true)+`<label>出图风格<select name="style">${catalog.styles.map(s=>choice(s,s,item.style)).join("")}</select></label>`}
    <label class="flex"><input name="active" type="checkbox" ${item.active?"checked":""}>启用，允许门店报单</label>
    <div class="tip">更改仅影响后续报单，原订单保留提交时的资料。</div>
    <p class="warning" hidden></p>
    <div class="actions flex"><button type="button" data-close>取消</button><button class="primary">保存</button></div></form>`)
  $("#edit").onsubmit=e=>{
    e.preventDefault()
    const f=e.target
    commit(f,kind,{id:item.id,version:item.version,...Object.fromEntries(new FormData(f)),active:f.elements.active.checked},"资料已保存")
  }
}
function importPanel(){
  openPanel("批量导入产品",`<form class="pad form" id="upload">
    <p>选择 UTF-8 编码的 CSV。按货号匹配已有产品，保留启用状态。缺少的选填列保留原值，列内留空则清空该字段。</p>
    <a href="./template.csv" download="产品导入模板.csv" class="link">${icon("export")}下载空白模板</a>
    <label>CSV 文件<input id="file" type="file" accept=".csv,text/csv" required></label>
    <div id="preview"></div><p class="warning" hidden></p>
    <button class="primary" disabled>确认导入</button></form>`,"wide")
  let payload
  const form=$("#upload"), file=$("#file"), preview=$("#preview"), button=$(".primary",form)
  file.onchange=async()=>{
    const f=file.files[0]
    button.disabled=true
    preview.textContent=""
    $(".warning",form).hidden=true
    if(!f)return
    try{
      file.disabled=true
      if(f.size>2_000_000)throw new Error("文件超过 2 MB，请分批导入。")
      const csv=await f.text()
      const result=await api("import",{},{csv})
      payload={rows:result.plan.map(row=>row.data)}
      preview.innerHTML=`<b>${["新增","更新","不变"].map(k=>k+" "+result.plan.filter(p=>p.action===k).length+" 款").join("　")}</b>
      <div class="scroll sample"><table><thead><tr><th>操作</th><th>货号</th><th>产品 / 规格</th><th>价格</th><th>出图备注</th></tr></thead>
      <tbody>${result.plan.map(({action,data:d,before})=>`<tr><td>${action}</td><td>${esc(d.sku)}</td><td>${esc(d.name)}<small>${esc(d.spec)}</small></td><td>${action==="更新"?price(before.cents)+" → ":""}¥${esc(d.price)}</td><td>${esc(d.note)}</td></tr>`).join("")}</tbody></table></div>`
      button.disabled=!result.plan.some(p=>p.action!=="不变")
    }catch(error){preview.textContent=error.message}
    finally{file.disabled=false}
  }
  form.onsubmit=e=>{e.preventDefault();commit(form,"import",payload,"导入完成")}
}

async function download(){
  const params=page==="daily"?{date}:filters
  const btn=$("#export")
  btn.disabled=true
  try{
    const version=sequence
    const fresh=await api(page,params)
    if(version!==sequence)throw new Error("筛选条件已改变，请重新导出。")
    const signature=rows=>rows.map(o=>o.id+"-"+o.version).join(",")
    if(signature(fresh.orders)!==signature(data.orders)){
      await load()
      throw new Error("有新报单或处理状态变化，已刷新，请核对后再次导出。")
    }
    const a=document.createElement("a")
    a.href=URL.createObjectURL(workbook(fresh.orders))
    a.download="价格牌-"+(params.date||"全部日期")+".xlsx"
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    toast("已导出分拣明细、出图汇总和产品合计")
  }catch(error){toast(error.message,true)}
  finally{btn.disabled=false}
}
document.addEventListener("click",e=>{
  const el=e.target.closest("button,tr")
  if(!el||el.disabled||el.hasAttribute("data-close"))return
  const row=el.closest("tr") || el
  const {sku,shop,order,edit:key}=row.dataset
  if(sku!==undefined)return breakdown(sku,false)
  if(shop)return breakdown(shop,true)
  if(order)return showOrder(order)
  if(key)return edit(key)
  if(el.dataset.offset){
    const day=new Date(date+"T12:00:00Z")
    day.setUTCDate(day.getUTCDate()+Number(el.dataset.offset))
    date=day.toISOString().slice(0,10)
    return load()
  }
  if(el.dataset.tab){tab=el.dataset.tab;query="";dashboard();return}
  if(el.dataset.pending){pending=el.dataset.pending==="1";dashboard();return}
  switch(el.id){
    case "refresh": load(true);break
    case "today":date="";query="";load();break
    case "latest":date=data.latest;load();break
    case "day-orders":filters={...resetFilters(),date}; location.hash="history";break
    case "sort":ascending=!ascending;summary();break
    case "new":edit();break
    case "import":importPanel();break
    case "reset":filters=resetFilters();load();break
    case "export":
      if(page==="history"&&filters.q!==$("#q").value.trim()){
        toast("请先点击查询，再导出筛选结果。",true);break
      }
      download();break
  }
})
window.addEventListener("hashchange",()=>{
  closePanel()
  managementQuery=enabled=query=""
  window.scrollTo(0,0)
  load()
})
window.addEventListener("focus",()=>{
  if(page==="daily"&&!$("#panel").open&&main.getAttribute("aria-busy")!=="true"&&!$("#find")?.value)load()
})
load()
