import {workbook,productTemplate,productFile} from "./excel.js?v=table-6"
import {api,advanceOrders,lineKey} from "./business.js?v=table-6"
import {user} from "./auth.js"
import {$,esc,price,icon,brand,pastry,choice,empty,toast,openPanel,closePanel} from "./common.js?v=pastries-5"

const routes = { daily:["grid","报单看板"], history:["orders","订单记录"], products:["box","产品管理"], shops:["store","门店管理"] }
const main = $("#main")
const resetFilters = () => ({start:"",end:"",store:"",stage:"有效订单",q:""})
let filters=resetFilters(), period=null, page, catalog, data, sequence=0
let tab="products", pending=false, ascending=false, query="", managementQuery="", enabled="1"
const nav=()=>Object.hasOwn(routes,location.hash.slice(1)) ? location.hash.slice(1) : "daily"
const match=(text,...fields)=>fields.join(" ").toLowerCase().includes(text.trim().toLowerCase())
const badge=(text,kind="")=>`<span class="badge ${kind}">${esc(text)}</span>`
const status=s=>badge(s,s==="待处理"?"amber":s==="已作废"?"":"green")
const shopBadge=s=>s==="普通版"?"":badge(s,"amber")
const label=(p,sub)=>`<span class="product">${pastry(p)}<span><b>${esc(p.name)}</b><small>${esc(sub)}</small></span></span>`
const search=(id,placeholder,value)=>`<label class="search">${icon("search",17)}<input type="search" id="${id}" placeholder="${placeholder}" aria-label="${placeholder}" maxlength="80" value="${esc(value)}"></label>`
const exportBtn=(text="导出 Excel")=>`<button class="primary" id="export" ${data.orders.some(o=>o.stage!=="已作废")?"":"disabled"}>${icon("export")}${text}</button>`
const activeOrders=()=>data.orders.filter(o=>o.stage!=="已作废")
const targets=["已出图","已装袋","已配送"]
const eligible=o=>["待处理","已出图","已装袋"].includes(o.stage)
const rangeLabel=({start,end})=>start===end?(start||"全部日期"):!start?"截至"+end:!end?start+"起":start+" 至 "+end
function shift(date,n){
  const dt=new Date(date+"T00:00:00Z")
  dt.setUTCDate(dt.getUTCDate()+n)
  const result=dt.toISOString().slice(0,10)
  return /^[0-9]{4}-/.test(result)&&!result.startsWith("0000")?result:null
}
function changeDates(start,end){
  period={start,end}
  query=""
  load()
}
function dates(){
  const field=(key,name)=>`<label><span>${name}</span><input type="date" id="${key}" name="${key}"
    aria-label="${name}日期" value="${period[key]}" required min="0001-01-01" max="9999-12-31"></label>`
  return `<div class="day-control flex">
    <div class="date-pair">
      <button class="icon" data-offset="-1" aria-label="上一时段">${icon("left",16)}</button>
      ${field("start","开始")}<span class="muted">至</span>${field("end","结束")}
      <button class="icon" data-offset="1" aria-label="下一时段">${icon("right",16)}</button>
    </div>
    <div class="date-presets">${[1,3,7].map(n=>`<button data-days="${n}" aria-pressed="${period.end===catalog.today&&period.start===shift(catalog.today,1-n)}">${n===1?"今天":"近"+n+"天"}</button>`).join("")}</div>
  </div>`
}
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
async function orderQuery(view,params){
  const activeOnly=view==="history"&&params.stage==="有效订单"
  const result=await api(view,activeOnly?{...params,stage:""}:params)
  if(activeOnly)result.orders=result.orders.filter(o=>o.stage!=="已作废")
  return result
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
    const result=page==="daily"?await api("daily",period||{start:cat.today,end:cat.today}):page==="history"?await orderQuery("history",filters):null
    if(id!==sequence)return
    catalog=cat
    data=result
    if(page==="daily"){
      period={start:data.start,end:data.end}
      dashboard()
    }else if(page==="history") historyView()
    else management()
    main.insertAdjacentHTML("beforeend",`<footer>巴德船长 · 价格牌工作台　/　管理员 ${esc(user.name)}　/　北京时间</footer>`)
    if(refresh)toast("数据已刷新")
  }catch(error){
    if(id===sequence){
      main.innerHTML=empty("读取失败",error.message,'<button id="refresh">重新加载</button>')
    }
  }finally{if(id===sequence)main.removeAttribute("aria-busy")}
}
function dashboard(){
  const r=data.report
  const open=catalog.shops.filter(s=>s.active||r.shops.some(x=>x.id===s.id))
  const metric=(sym,title,number,unit,cls="")=>`<div class="metric ${cls}"><div>${icon(sym,18)}${title}</div><strong>${number}</strong>${unit}</div>`
  main.innerHTML=`<div class="headline dashboard-head">
    <h1>报单汇总</h1>
    ${dates()}
    <div class="flex actions"><button id="refresh" aria-label="刷新">${icon("reload")}</button>
    <button id="batch" class="batch-action" ${data.orders.some(eligible)?"":"disabled"}>${icon("orders",17)}批量处理</button>${exportBtn()}</div>
  </div>
  <section class="card banner" aria-label="所选日期汇总">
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
  for(const input of [$("#start"),$("#end")]){
    input.onchange=()=>{
      let start=$("#start").value,end=$("#end").value
      if(!start||!end||!input.validity.valid){input.value=period[input.id];return}
      if(start>end){
        if(input.id==="start")end=start
        else start=end
        toast("已同步调整为单日，可再选另一端日期。")
      }
      changeDates(start,end)
    }
  }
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
      `<p class="tip">${pending?"没有待报门店":"所选日期没有有效订单"}</p>`}</div>
    <button class="link all-orders" id="day-orders">查看这段时间的订单 ${icon("arrow",16)}</button>`
}
function summary(){
  const products=tab==="products", r=data.report
  const list=r[tab].filter(p=>match(query,p.name,p.sku,p.spec,p.manual?"门店手填":""))
  const available=batchScope()
  $("#batch").disabled=!available.length
  $("#batch").title=query&&products?"请先清空产品搜索，或到订单记录勾选整单":available.length?"按门店批量更新订单":"暂无可处理的订单"
  if(ascending)list.reverse()
  if(!list.length){
    const setup=!catalog.products.some(p=>p.active)
    const action=setup?'<a href="#products" class="btn">维护产品</a>':data.latest?`<button id="latest">查看最近报单日 · ${data.latest}</button>`:""
    $("#results").innerHTML=query?empty("没有匹配的记录","请换一个关键词。"):empty("所选日期暂无有效订单",setup?"可维护固定产品，也可由门店手填报单。":"门店提交后，汇总会在这里显示。",action)
    return
  }
  const total=k=>list.reduce((a,p)=>a+p[k],0)
  $("#results").innerHTML=`<table class="summary">
    <thead><tr><th>${products?"产品名称":"门店名称"}</th><th class="secondary">${products?"货号":"订单数"}</th><th class="secondary">${products?"门店数":"产品数"}</th>
    <th>${icon("h",16)}横版</th><th>${icon("v",16)}竖版</th>
    <th aria-sort="${ascending?"ascending":"descending"}"><button class="link" id="sort">合计${icon("sort",15)}</button></th><th></th></tr></thead>
    <tbody>${list.map(p=>`<tr ${products?`data-sku="${esc(lineKey(p))}"`:`data-shop="${p.id}"`}>
      <td><button class="rowname">${products?label(p,p.manual?"门店手填 · "+price(p.cents):[p.spec,p.variants>1?"多版本":""].filter(Boolean).join(" · ")):"<span>"+esc(p.name)+shopStatus(p.id)+"</span>"}</button></td>
      <td class="secondary">${products?esc(p.manual?"—":p.sku):p.orders}</td><td class="secondary">${products?p.shops:p.skus}</td>
      <td>${p.h}</td><td>${p.v}</td><td class="sum">${p.qty}</td><td>${icon("right",16)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>${query?"筛选小计":"合计"} · ${list.length} ${products?"款":"家"}</td><td class="secondary"></td><td class="secondary"></td><td>${total("h")}</td><td>${total("v")}</td><td>${total("qty")}</td><td></td></tr></tfoot></table>`
}
function shopStatus(id){
  const rows=activeOrders().filter(o=>o.shop_id===id)
  const stages=[...new Set(rows.map(o=>o.stage))]
  if(stages.length===1)return `<small>${status(stages[0])}</small>`
  return `<small>${catalog.stages.filter(s=>stages.includes(s)).map(s=>s+" "+rows.filter(o=>o.stage===s).length).join(" · ")}</small>`
}
function batchScope(){
  if(query&&tab==="products")return []
  const shown=new Set(data.report.shops.filter(s=>match(query,s.name)).map(s=>s.id))
  return data.orders.filter(o=>eligible(o)&&shown.has(o.shop_id))
}
const sumQty=list=>list.reduce((n,o)=>n+o.qty,0)
const counts=list=>`${list.length} 单 · ${sumQty(list)} 张`
function batchBar(list,single=false){
  if(!list.length)return '<div class="panel-bottom muted">这家店的有效订单都已配送</div>'
  const initial=list.reduce((n,o)=>Math.min(n,catalog.stages.indexOf(o.stage)),targets.length-1)
  return `<form class="panel-bottom bulk-form" id="bulk-form">
    <div class="between"><b>${single?"整店处理":"统一标记为"}</b><span id="affected" aria-live="polite"></span></div>
    <div class="status-options" role="group" aria-label="目标处理状态">
    ${targets.map((s,i)=>`<button type="button" data-target="${s}" aria-pressed="${i===initial}" ${i<initial?"disabled":""}>${s}</button>`).join("")}
    </div>
    <small id="skip"></small>
    <p class="warning" hidden role="alert"></p>
    <button class="primary" id="apply-batch" type="submit"></button>
  </form>`
}
function bindBatch(list){
  const form=$("#bulk-form")
  if(!form)return
  const panel=$("#panel"), apply=$("#apply-batch"), warning=$(".warning",form)
  const toggles=[...form.querySelectorAll("[data-target]")]
  const single=$("#all-shops")===null
  const checks=[...panel.querySelectorAll("[data-pick-shop]")]
  const all=$("#all-shops")
  let target=toggles.find(b=>b.getAttribute("aria-pressed")==="true").dataset.target
  let changing=[]
  function show(){
    const chosen=new Set(checks.filter(c=>c.checked).map(c=>Number(c.dataset.pickShop)))
    if(all){
      all.checked=chosen.size===checks.length
      all.indeterminate=chosen.size>0&&!all.checked
    }
    const selected=single?list:list.filter(o=>chosen.has(o.shop_id))
    changing=selected.filter(o=>catalog.stages.indexOf(o.stage)<catalog.stages.indexOf(target))
    const skipped=selected.length-changing.length
    const shops=new Set(changing.map(o=>o.shop_id)).size
    $("#affected").textContent=(single?"":shops+" 家 · ")+counts(changing)
    $("#skip").textContent=(skipped?`跳过 ${skipped} 单。`:"")+"逐单保存，处理完成前请勿关闭页面。"
    apply.disabled=!changing.length
    apply.textContent=changing.length?`确认将 ${changing.length} 单标为${target}`:selected.length?"没有需要更新的订单":"请选择门店"
    for(const button of toggles)button.setAttribute("aria-pressed",button.dataset.target===target)
  }
  for(const button of toggles)button.onclick=()=>{target=button.dataset.target;show()}
  if(all)all.onchange=()=>{for(const c of checks)c.checked=all.checked;show()}
  for(const c of checks)c.onchange=show
  show()
  form.onsubmit=async e=>{
    e.preventDefault()
    if(panel.dataset.busy||apply.disabled||!changing.length)return
    const orders=changing.slice()
    const stage=target
    panel.dataset.busy="1"
    panel.oncancel=e=>e.preventDefault()
    panel.inert=true
    apply.textContent="正在保存…"
    warning.hidden=true
    let result
    try{
      result=await advanceOrders(orders,stage,(n,total)=>{
        apply.textContent=`正在保存 ${n+1} / ${total} …`
      })
    }catch(error){
      warning.hidden=false
      const n=error.updated||0
      const cause=error.status===409?"下一单有变化。":"下一单结果待核实。"
      warning.textContent=`${orders.length} 单中已确认更新 ${n} 单。${cause}已暂停，请先刷新核对。`
      panel.addEventListener("close",()=>load(),{once:true})
      apply.disabled=true
      apply.textContent="请刷新后再处理"
      for(const control of [...checks,...toggles,all])if(control)control.disabled=true
      return
    }finally{
      panel.inert=false
      panel.oncancel=null
      delete panel.dataset.busy
    }
    closePanel()
    await load()
    toast(`已将 ${result.updated} 单标为${stage}`)
  }
}
function batchPanel(list){
  if(!list.length)return
  const shops=new Map()
  for(const o of list){
    if(!shops.has(o.shop_id))shops.set(o.shop_id,[])
    shops.get(o.shop_id).push(o)
  }
  const grouped=Array.from(shops).sort(([a],[b])=>a-b)
  openPanel("批量处理",`<div class="batch-pick">
    <div class="batch-note">${rangeLabel(page==="daily"?period:filters)} · ${page==="daily"?"未配送订单":"已勾选的订单"}</div>
    <label class="between pick-all"><span class="flex"><input type="checkbox" id="all-shops" checked>全选门店</span><span>${shops.size} 家 · ${counts(list)}</span></label>
    ${grouped.map(([id,rows])=>`<label class="shop-pick"><input type="checkbox" checked data-pick-shop="${id}">
      <span class="grow"><b>${esc(rows[0].shop)}</b><small>${catalog.stages.filter(s=>rows.some(o=>o.stage===s)).map(s=>s+" "+rows.filter(o=>o.stage===s).length).join(" · ")}</small></span>
      <span>${counts(rows)}</span></label>`).join("")}
    </div>${batchBar(list)}`)
  bindBatch(list)
}
function breakdown(key, byShop){
  const list=activeOrders().filter(o=>!byShop||o.shop_id===Number(key))
  const product=byShop?null:data.report.products.find(p=>lineKey(p)===key)
  const title=byShop?list[0].shop:product.name
  const groups=list.flatMap(o=>o.items.filter(i=>byShop||lineKey(i)===key).map(i=>({o,i})))
  const qty=groups.reduce((n,row)=>n+row.i.qty,0)
  const editable=byShop?list.filter(eligible):[]
  openPanel(title,`<div class="pad"><p class="muted">${rangeLabel(period)} · ${byShop?"门店分拣明细":product.manual?"门店手填 · "+price(product.cents):esc(product.sku)} · 共 ${qty} 张</p>
    <div class="lines">${groups.map(({o,i})=>`<button data-order="${o.id}" class="detail-line">
      <span><b>${esc(byShop?i.name:o.shop)}</b> ${shopBadge(o.style)}
      <small>${esc([i.manual?"门店手填":byShop?i.sku:i.name,i.spec,price(i.cents)].filter(Boolean).join(" · "))}</small>
      <small>${esc(o.author)} · ${o.created.slice(period.start===period.end?11:5,16)} · ${o.number}</small></span>
      <span class="line-status"><strong>${i.direction} × ${i.qty}</strong>${status(o.stage)}</span>${icon("right",16)}</button>`).join("")}</div></div>${byShop?batchBar(editable,true):""}`)
  if(byShop)bindBatch(editable)
}

const removeButton=`<button class="remove-action" id="bulk-remove" disabled>
  <svg class="ico" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 14q.1 1 1 1h10q.9 0 1-1l1-14M10 10v7m4-7v7"/></svg>批量删除</button>`

// Use the same authenticated, version-checked operations as the single-row editors.
async function retire(kind,row){
  const {id,version,name}=row
  if(!Number.isSafeInteger(id)||!Number.isSafeInteger(version))throw new Error()
  if(kind==="history"){
    const result=await api("stage",{},{id,version,stage:"已作废"})
    if(result?.ok!==true)throw new Error()
    return
  }
  const fields=kind==="products"
    ? {sku:row.sku,spec:row.spec,note:row.note,price:(row.cents/100).toFixed(2)}
    : {style:row.style}
  const result=await api(kind,{},{id,version,name,...fields,active:false})
  if(result?.id!==id)throw new Error()
}
function removePanel(kind,rows){
  if(kind!==page||!rows.length||main.getAttribute("aria-busy")==="true")return
  const orders=kind==="history",products=kind==="products"
  const noun=orders?"订单":products?"产品":"门店"
  const unit=orders?"单":products?"款":"家"
  const delivered=orders?rows.filter(o=>o.stage==="已配送").length:0
  const summary=orders?counts(rows):`${rows.length} ${unit}${noun}`
  const detail=r=>orders?[r.shop, r.number+" · "+r.stage+" · "+r.qty+" 张"]:
    [r.name,products?[r.sku,r.spec,price(r.cents)].filter(Boolean).join(" · "):r.style]
  const tip=orders?"订单将作废，不再计入汇总和 Excel。可在“已作废”中打开订单，修改状态恢复。":
    `所选${noun}将停用，报单页不再显示。历史订单和原价保留，可在“已停用”中重新启用。`
  const seq=sequence
  openPanel("批量删除"+noun,`<div class="pad form">
    <h3>已选 ${summary}</h3>
    <p class="warning">${delivered?`其中有 ${delivered} 单已配送。`:""}${tip}</p>
    <ul class="remove-list">${rows.map(r=>{
      const [name,info]=detail(r)
      return `<li><b>${esc(name)}</b><small>${esc(info)}</small></li>`
    }).join("")}</ul></div>
    <div class="panel-bottom"><small id="remove-progress" role="status">逐条保存，完成前请勿关闭页面。</small>
    <div class="flex actions"><button data-close>取消</button>
    <button class="primary" id="confirm-remove">确认删除 ${rows.length} ${unit}</button></div></div>`)
  const panel=$("#panel"),button=$("#confirm-remove"),progress=$("#remove-progress")
  button.onclick=async()=>{
    if(panel.dataset.busy||button.disabled)return
    if(seq!==sequence||nav()!==kind){closePanel();return toast("列表已变化，请重新选择。",true)}
    button.disabled=true
    panel.dataset.busy="1"
    panel.oncancel=e=>e.preventDefault()
    for(const b of panel.querySelectorAll("[data-close]"))b.disabled=true
    let saved=0
    try{
      for(const row of rows){
        progress.textContent=`正在保存 ${saved+1} / ${rows.length}，请勿关闭页面。`
        await retire(kind,row)
        saved++
      }
    }catch(error){
      progress.className="warning"
      const reason=error.status===409?"下一条已被修改。":"下一条结果待核实。"
      progress.textContent=`已暂停，确认完成 ${saved} / ${rows.length} ${unit}。${reason}关闭后将刷新列表，请核对后再操作。`
      button.hidden=true
      $(".panel-bottom [data-close]",panel).textContent="关闭并刷新"
      panel.addEventListener("close",()=>load(),{once:true})
      return
    }finally{
      for(const b of panel.querySelectorAll("[data-close]"))b.disabled=false
      panel.oncancel=null
      delete panel.dataset.busy
    }
    closePanel()
    await load()
    toast((orders?"已作废 ":"已停用 ")+summary)
  }
}
function historyView(){
  main.innerHTML=`<div class="headline"><h1>订单记录</h1><span class="muted">共 ${data.orders.length} 单</span>
   <div class="flex actions"><button id="refresh">${icon("reload")}刷新</button>${exportBtn("导出筛选结果")}</div></div>
   <section class="card data">
   <form id="filters" class="bar filters">
    <label>开始<input type="date" name="start" aria-label="开始日期" value="${filters.start}" max="9999-12-31"></label>
    <label>结束<input type="date" name="end" aria-label="结束日期" value="${filters.end}" max="9999-12-31"></label>
    <select name="store" aria-label="筛选门店"><option value="">全部门店</option>${catalog.shops.map(s=>choice(s.id,s.name,filters.store)).join("")}</select>
    <select name="stage" aria-label="筛选状态">${choice("有效订单","有效订单",filters.stage)}${choice("","全部状态",filters.stage)}${catalog.stages.map(s=>choice(s,s,filters.stage)).join("")}</select>
    ${search("q","单号、门店、提交人、产品或货号",filters.q)}
    <button class="primary">查询</button><button type="button" id="reset">重置</button>
   </form>
   ${!data.orders.length?empty("没有符合条件的订单","换个日期或重置筛选条件。"):`<div class="selection-bar">
      <label class="flex"><input id="all-orders" type="checkbox">全选有效订单</label>
      <span id="picked-count" class="muted" aria-live="polite"></span>
      <div class="flex actions"><button class="batch-action" id="batch-orders" disabled>${icon("orders",17)}批量处理</button>${removeButton}</div></div>
     <div class="scroll"><table class="history"><thead>
      <tr><th class="select-cell">选择</th><th>门店 / 订单号</th><th>提交人</th><th>提交时间</th><th>产品</th><th>数量</th><th>处理状态</th><th></th></tr></thead>
      <tbody>${data.orders.map(o=>`<tr data-order="${o.id}">
        <td class="select-cell"><input type="checkbox" aria-label="选择 ${esc(o.shop)} ${o.number}" data-pick="${o.id}" ${o.stage==="已作废"?"disabled":""}></td>
        <td><button class="rowname"><span>${esc(o.shop)}<small>${o.number}</small></span></button></td>
        <td>${esc(o.author)}<small>来源 · ${esc(o.account)}</small></td><td>${o.created}</td><td>${o.items.length} 款</td><td><b>${o.qty} 张</b></td><td>${status(o.stage)}</td>
        <td><span class="link">查看 ${icon("right",16)}</span></td></tr>`).join("")}</tbody></table></div>`}</section>
   <p class="tip">免登录订单的门店和姓名由提交人填写。异常需求请向门店核实。查询匹配整单，已作废订单不计入汇总和导出。</p>`
  const form=$("#filters")
  const picks=[...main.querySelectorAll("[data-pick]:enabled")],all=$("#all-orders"),bulk=$("#batch-orders")
  const current=()=>({...Object.fromEntries(new FormData(form)),q:$("#q").value.trim()})
  const dirty=()=>Object.entries(current()).some(([k,v])=>v!==filters[k])
  const selected=()=>{
    const ids=new Set(picks.filter(c=>c.checked).map(c=>Number(c.dataset.pick)))
    return data.orders.filter(o=>ids.has(o.id))
  }
  const update=()=>{
    $("#export").disabled=dirty()||!activeOrders().length
    if(!all)return
    const rows=selected()
    all.disabled=!picks.length
    all.checked=!!rows.length&&rows.length===picks.length
    all.indeterminate=!!rows.length&&!all.checked
    const delivered=rows.filter(o=>o.stage==="已配送").length
    bulk.disabled=!rows.some(eligible)||dirty()
    $("#bulk-remove").disabled=!rows.length||dirty()
    $("#picked-count").textContent=rows.length?"已选 "+counts(rows)+(delivered?" · 批量处理跳过已配送 "+delivered+" 单":""):"可选 "+picks.length+" 单"
  }
  if(all){
    all.onchange=()=>{for(const c of picks)c.checked=all.checked;update()}
    for(const c of picks)c.onchange=update
    bulk.onclick=()=>{if(!dirty())batchPanel(selected().filter(eligible))}
    $("#bulk-remove").onclick=()=>{if(!dirty())removePanel("history",selected())}
  }
  update()
  form.oninput=update
  form.onsubmit=e=>{
    e.preventDefault()
    const next=current()
    if(next.start&&next.end&&next.start>next.end){
      toast("结束日期不能早于开始日期，请重新选择。",true)
      update()
      return
    }
    filters=next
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
   <div class="flex actions">${isProduct?`<button id="import">${icon("upload")}导入产品</button>`:""}
   <button id="new" class="primary">${icon("plus")}新增${noun}</button></div></div>
   <section class="card data"><div class="bar filters">
     <strong>已启用 ${catalog[page].filter(p=>p.active).length} / ${catalog[page].length} ${isProduct?"款":"家"}</strong>
     ${search("admin-search",isProduct?"搜索货号、名称、规格":"搜索门店",managementQuery)}
     <select aria-label="启用状态" id="enabled">${[["","全部状态"],[1,"已启用"],[0,"已停用"]].map(([v,n])=>choice(v,n,enabled)).join("")}</select>
   </div><div id="managed"></div></section>
   <p class="tip">${isProduct?"每个规格使用独立货号。新增产品排在前面，修改价格不影响历史订单。":"门店风格用于后台分组和表格导出，无需店长选择。"} 批量删除后，可在“已停用”中重新启用。</p>`
  $("#admin-search").oninput=e=>{managementQuery=e.target.value;manageRows()}
  $("#enabled").onchange=e=>{enabled=e.target.value;manageRows()}
  manageRows()
}
function manageRows(){
  const isProduct=page==="products"
  const records=catalog[page].filter(p=>(enabled===""||String(Number(p.active))===enabled)&&match(managementQuery,p.name,p.sku,p.spec))
  if(isProduct)records.sort((a,b)=>b.id-a.id)
  const titles=isProduct?["产品名称","货号","规格","价格","出图备注"]:["门店名称","出图风格"]
  const noun=isProduct?"产品":"门店",unit=isProduct?"款":"家"
  $("#managed").innerHTML=records.length?`<div class="selection-bar">
    <label class="flex"><input id="all-records" type="checkbox">全选已启用${noun}</label>
    <span id="picked-count" class="muted" aria-live="polite"></span>${removeButton}</div>
    <div class="scroll"><table class="manage"><thead><tr><th class="select-cell">选择</th>
    ${titles.map(t=>`<th>${t}</th>`).join("")}<th>状态</th><th>操作</th></tr></thead>
    <tbody>${records.map(p=>`<tr data-edit="${p.id}">
      <td class="select-cell"><input type="checkbox" aria-label="选择 ${esc(p.name)} ${esc(p.sku||'')}" data-record="${p.id}" ${p.active?"":"disabled"}></td>
      ${isProduct?`<td>${label(p,"")}</td><td>${esc(p.sku)}</td><td>${esc(p.spec)||"—"}</td><td>${price(p.cents)}</td><td>${esc(p.note)||"—"}</td>`
      :`<td><b>${esc(p.name)}</b></td><td>${esc(p.style)}</td>`}
      <td>${p.active?badge("已启用","green"):badge("已停用")}</td>
      <td><button class="link">${icon("edit",16)}编辑</button></td></tr>`).join("")}</tbody></table></div>`:
    empty("暂无匹配的资料",catalog[page].length?"请检查关键词或状态。":isProduct?"点击右上角新增，或从表格导入产品。":"点击右上角新增门店。")
  if(!records.length)return
  const picks=[...main.querySelectorAll("[data-record]:enabled")]
  const all=$("#all-records"),remove=$("#bulk-remove")
  const update=()=>{
    const n=picks.filter(c=>c.checked).length
    all.disabled=!picks.length
    all.checked=!!n&&n===picks.length
    all.indeterminate=!!n&&!all.checked
    remove.disabled=!n
    $("#picked-count").textContent=n?`已选 ${n} ${unit}`:`可选 ${picks.length} ${unit}`
  }
  all.onchange=()=>{for(const c of picks)c.checked=all.checked;update()}
  for(const c of picks)c.onchange=update
  remove.onclick=()=>{
    const ids=new Set(picks.filter(c=>c.checked).map(c=>Number(c.dataset.record)))
    removePanel(isProduct?"products":"shops",records.filter(p=>p.active&&ids.has(p.id)))
  }
  update()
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
  openPanel("批量导入产品",`<form id="upload"><div class="pad form">
    <div class="import-top">
      <div class="switch" role="group" aria-label="导入方式">
        <button type="button" id="from-file" aria-pressed="true">${icon("upload",16)}上传表格</button>
        <button type="button" id="from-paste" aria-pressed="false">${icon("orders",16)}粘贴表格</button>
      </div>
      <div class="flex templates">
        <button type="button" class="link" id="xlsx-template">${icon("export",16)}下载 Excel 模板</button>
        <a href="./template.csv" download="产品导入模板.csv" class="link">CSV 模板</a>
      </div>
    </div>
    <div id="file-area" class="import-source">
      <label>选择 Excel 或 CSV 文件
        <input id="file" type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      </label>
      <small>Excel、WPS 直接保存为 .xlsx 即可。普通中文 CSV 自动识别，无需转换编码。</small>
      <label id="sheet-area" hidden>选择工作表<select id="worksheet"></select></label>
    </div>
    <label id="paste-area" class="import-source" hidden>从 Excel 或 WPS 复制，连同第一行表头一起粘贴
      <textarea id="paste-grid" rows="4" spellcheck="false" placeholder="货号　产品名称　规格　价格　出图备注"></textarea>
      <small>旧版 .xls 或含公式的表格也可以这样导入。</small>
    </label>
    <div class="import-help">必填 <b>货号、产品名称、价格</b>，规格和出图备注选填。每次最多 2,000 行、5 MB。
      <small>同货号更新资料并保留启用状态。省略选填列会保留原值，保留该列但留空会清空原值。</small></div>
    <div id="preview" aria-live="polite"></div><p class="warning" hidden role="alert"></p>
    </div><div class="panel-bottom"><div class="flex actions"><button type="button" data-close>取消</button>
    <button class="primary" disabled>确认导入</button></div></div></form>`,"wide")
  const form=$("#upload"), file=$("#file"), preview=$("#preview"), button=$(".primary",form)
  const paste=$("#paste-grid"),sheet=$("#worksheet"),warning=$(".warning",form)
  const upload=$("#from-file"),clipboard=$("#from-paste")
  let source,payload,revision=0,timer
  $("#xlsx-template").onclick=()=>{
    const a=document.createElement("a")
    a.download="产品导入模板.xlsx"
    a.href=URL.createObjectURL(productTemplate())
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }
  function reset(){
    clearTimeout(timer)
    payload=null
    button.disabled=true
    button.textContent="确认导入"
    preview.textContent=""
    warning.hidden=true
    return ++revision
  }
  function switchMode(pasting){
    reset()
    $("#paste-area").hidden=!pasting
    $("#file-area").hidden=pasting
    upload.setAttribute("aria-pressed",!pasting)
    clipboard.setAttribute("aria-pressed",pasting)
    if(pasting){paste.focus();paste.oninput()}
    else if(source)show(source)
    else if(file.files.length)file.onchange()
  }
  upload.onclick=()=>switchMode(false)
  clipboard.onclick=()=>switchMode(true)
  function failed(id,error){
    if(id!==revision||!form.isConnected)return
    reset()
    warning.hidden=false
    warning.textContent=error.message||"无法读取文件，请复制表格后粘贴。"
  }
  file.onchange=async()=>{
    const id=reset(),f=file.files[0]
    source=null
    sheet.innerHTML=""
    $("#sheet-area").hidden=true
    if(!f)return
    preview.textContent="正在读取表格…"
    try{
      const next=await productFile(f)
      if(id!==revision||!form.isConnected)return
      source=next
      sheet.innerHTML=next.names.map((s,i)=>choice(i,s,0)).join("")
      $("#sheet-area").hidden=next.names.length<2
      show(next)
    }catch(error){failed(id,error)}
  }
  sheet.onchange=()=>show(source)
  paste.oninput=()=>{
    reset()
    if(paste.value.trim())timer=setTimeout(()=>show({label:"粘贴表格",names:[],read:()=>paste.value}),200)
  }
  async function show(input){
    const id=reset(),index=Number(sheet.value)||0
    preview.textContent="正在生成预览…"
    try{
      const table=await input.read(index)
      if(id!==revision||!form.isConnected)return
      const {plan}=await api("import",{},{table})
      if(id!==revision||!form.isConnected)return
      const changed=plan.filter(p=>p.action!=="不变").length
      const clear=plan.filter(({data:d,before:b})=>b&&(b.spec&&!d.spec||b.note&&!d.note)).length
      const desc=[input.label,input.names[index]].filter(Boolean).join(" · ")
      preview.innerHTML=`<div class="import-counts"><small>${esc(desc)}</small><b>${["新增","更新","不变"].map(k=>k+" "+plan.filter(p=>p.action===k).length+" 款").join("　")}</b></div>
      ${plan.ignored.length?`<small>已忽略其余列　${esc(plan.ignored.join("、"))}</small>`:""}
      ${clear?`<p class="warning">有 ${clear} 款产品的规格或备注将被清空，请核对。</p>`:""}
      <div class="scroll sample"><table><thead><tr><th>操作</th><th>货号</th><th>产品 / 规格</th><th>价格</th><th>出图备注</th></tr></thead>
      <tbody>${plan.map(({action,data:d,before})=>`<tr><td>${action}</td><td>${esc(d.sku)}</td><td>${esc(d.name)}<small>${esc(d.spec)}</small></td><td>${action==="更新"&&before.cents!==Math.round(Number(d.price)*100)?price(before.cents)+" → ":""}${price(Math.round(Number(d.price)*100))}</td><td>${esc(d.note)}</td></tr>`).join("")}</tbody></table></div>`
      payload={rows:plan.filter(p=>p.action!=="不变").map(p=>p.data)}
      button.disabled=!changed
      button.textContent=changed?`确认导入 ${changed} 款`:"没有需要更新的产品"
    }catch(error){failed(id,error)}
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!payload||button.disabled||!payload.rows.length)return
    const panel=$("#panel")
    panel.dataset.busy="1"
    panel.oncancel=ev=>ev.preventDefault()
    panel.inert=true
    button.disabled=true
    const text=button.textContent
    button.textContent="正在导入…"
    warning.hidden=true
    try{
      const result=await api("import",{},payload)
      if(result?.ok!==true)throw new Error("未收到导入确认，请刷新产品列表核对。")
    }catch(error){
      warning.hidden=false
      warning.textContent=error.message
      button.disabled=false
      button.textContent=text
      return
    }finally{panel.inert=false;panel.oncancel=null;delete panel.dataset.busy}
    closePanel()
    managementQuery=""
    enabled="1"
    await load()
    toast("已导入 "+payload.rows.length+" 款产品")
  }
}

async function download(){
  const params=page==="daily"?period:filters
  const btn=$("#export")
  btn.disabled=true
  try{
    const version=sequence
    const fresh=await orderQuery(page,params)
    if(version!==sequence)throw new Error("筛选条件已改变，请重新导出。")
    const signature=rows=>rows.map(o=>o.id+"-"+o.version).join(",")
    if(signature(fresh.orders)!==signature(data.orders)){
      await load()
      throw new Error("有新报单或处理状态变化，已刷新，请核对后再次导出。")
    }
    const a=document.createElement("a")
    a.href=URL.createObjectURL(workbook(fresh.orders))
    a.download="价格牌-"+rangeLabel(params).replace(" 至 ","至")+".xlsx"
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    toast("已导出分拣明细、出图汇总和产品合计")
  }catch(error){toast(error.message,true)}
  finally{btn.disabled=false}
}
document.addEventListener("click",e=>{
  if(e.target.closest(".select-cell"))return
  const el=e.target.closest("button,tr")
  if(!el||el.disabled||el.hasAttribute("data-close"))return
  const row=el.closest("tr") || el
  const {sku,shop,order,edit:key}=row.dataset
  if(sku!==undefined)return breakdown(sku,false)
  if(shop)return breakdown(shop,true)
  if(order)return showOrder(order)
  if(key)return edit(key)
  if(el.dataset.offset){
    const days=1+(Date.parse(period.end)-Date.parse(period.start))/86400000
    const by=days*Number(el.dataset.offset)
    const start=shift(period.start,by),end=shift(period.end,by)
    if(!start||!end)return toast("超出可选日期范围。",true)
    return changeDates(start,end)
  }
  if(el.dataset.days)return changeDates(shift(catalog.today,1-Number(el.dataset.days)),catalog.today)
  if(el.dataset.tab){tab=el.dataset.tab;query="";dashboard();return}
  if(el.dataset.pending){pending=el.dataset.pending==="1";dashboard();return}
  switch(el.id){
    case "refresh": load(true);break
    case "batch":batchPanel(batchScope());break
    case "latest":changeDates(data.latest,data.latest);break
    case "day-orders":filters={...resetFilters(),...period}; location.hash="history";break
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
  if(page==="daily"&&nav()==="history"&&period)filters={...resetFilters(),...period}
  closePanel()
  managementQuery=query=""
  enabled="1"
  window.scrollTo(0,0)
  load()
})
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden&&page==="daily"&&!$("#panel").open&&main.getAttribute("aria-busy")!=="true"&&!$("#find")?.value)load()
})
load()
