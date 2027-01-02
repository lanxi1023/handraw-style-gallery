import {rpc} from "./auth.js"

// Handwritten items never share a grouping key with an official SKU.
export const lineKey=i=>JSON.stringify(i.manual?["manual",i.name,i.cents]:["sku",i.sku])
// Group snapshots without conflating separate prices, templates or directions.
export function report(orders){
  const products=new Map(),shops=new Map()
  const res={orders:0,h:0,v:0,qty:0}
  for(const o of orders){
    if(o.stage==="已作废")continue
    res.orders++
    if(!shops.has(o.shop_id))shops.set(o.shop_id,{id:o.shop_id,name:o.shop,orders:0,skus:new Set(),h:0,v:0,qty:0})
    const s=shops.get(o.shop_id)
    s.orders++
    for(const i of o.items){
      const key=lineKey(i)
      if(!products.has(key))products.set(key,{sku:i.sku,name:i.name,spec:i.spec,manual:!!i.manual,cents:i.cents,variants:new Set(),shops:new Set(),h:0,v:0,qty:0})
      const p=products.get(key)
      p.shops.add(o.shop_id)
      p.variants.add(JSON.stringify([i.name,i.spec,i.cents]))
      s.skus.add(key)
      for(const row of [p,s,res]){
        row[i.direction==="横版"?"h":"v"]+=i.qty
        row.qty+=i.qty
      }
    }
  }
  res.products=Array.from(products.values(),p=>({...p,shops:p.shops.size,variants:p.variants.size}))
    .sort((a,b)=>b.qty-a.qty||a.sku.localeCompare(b.sku))
  res.shops=Array.from(shops.values(),s=>({...s,skus:s.skus.size})).sort((a,b)=>b.qty-a.qty||a.id-b.id)
  return res
}

async function pages(filter,call){
  const orders=[]
  let before,latest
  do{
    const result=await call("orders",{...filter,before})
    if(!Array.isArray(result?.orders))throw new Error("订单响应不完整，请重新加载。")
    if(!before)latest=result.latest
    for(const o of result.orders){
      if(!Number.isSafeInteger(o.id)||o.id<=0||(orders.length&&o.id>=orders.at(-1).id)||
        !o.items?.length||o.qty!==o.items.reduce((n,i)=>n+i.qty,0))throw new Error("订单明细不完整，已停止汇总。")
      orders.push(o)
    }
    if(result.next!=null&&(!result.orders.length||result.next!==orders.at(-1).id))
      throw new Error("分页信息不完整，请重新加载。")
    before=result.next
  }while(before!=null)
  return {orders,latest}
}

// The existing hosted RPC accepts a calendar day and an ID cursor. Its timestamps
// are already formatted in Beijing time. Don't send local-only start/end fields.
export async function readOrders(filter,call=rpc){
  const {start="",end="",...rest}=filter
  if(start&&end&&start>end)throw new Error("请检查起止日期。")
  const days=start&&end?(Date.parse(end)-Date.parse(start))/86400000+1:0
  const results=[]
  if(days>=1&&days<=14){
    for(let i=0;i<days;i+=3){
      const tasks=Array.from({length:Math.min(3,days-i)},(_,j)=>{
        const date=new Date(Date.parse(start)+(i+j)*86400000).toISOString().slice(0,10)
        return pages({...rest,date},call)
      })
      results.push(...await Promise.all(tasks))
    }
  }else results.push(await pages(rest,call))
  const orders=[],seen=new Set()
  for(const result of results)for(const o of result.orders){
    if(!/^\d{4}-\d{2}-\d{2} /.test(o.created)||seen.has(o.id))
      throw new Error("订单数据异常，请刷新后再汇总。")
    const day=o.created.slice(0,10)
    if(start&&day<start||end&&day>end)continue
    seen.add(o.id)
    orders.push(o)
  }
  orders.sort((a,b)=>b.created.localeCompare(a.created)||b.id-a.id)
  return {orders,start,end,latest:results[0]?.latest}
}

// Each operation is checked (including its original version) and audited by
// the existing hosted admin RPC. Stop on the first uncertain result, never retry blindly.
export async function advanceOrders(rows,stage,progress){
  const stages=["待处理","已出图","已装袋","已配送"]
  const rank=stages.indexOf(stage)
  if(rank<1||!rows.length||new Set(rows.map(o=>o.id)).size!==rows.length||
     rows.some(o=>!stages.slice(0,rank).includes(o.stage)))throw new Error("请重新选择订单。")
  let updated=0
  for(const {id,version} of rows){
    progress?.(updated,rows.length)
    try{
      const result=await rpc("stage",{id,version,stage})
      if(result?.ok!==true)throw new Error()
      updated++
    }catch(error){
      throw Object.assign(new Error("批量处理暂停"),{updated,status:error.status})
    }
  }
  return {updated}
}

function csvRows(text){
  if(text.length>5_000_000)throw new Error("表格过大，请分批导入。")
  if(text.includes("\uFFFD")||text.includes("\0"))throw new Error("有无法识别的字符，请上传原始 Excel 文件或直接粘贴表格。")
  text=text.replace(/^\uFEFF/,"").replace(/^(?:[ \t]*\r?\n)+/,"")
  const sep=/^sep=([,;\t])\r?\n/i.exec(text)
  if(sep)text=text.slice(sep[0].length)
  const head=text.split(/[\r\n]/,1)[0]
  const delimiter=sep?.[1]||(head.includes("\t")?"\t":head.includes(";")&&!head.includes(",")?";":",")
  const rows=[]
  let row=[],field="",inside=false,closed=false,line=1
  const put=()=>{
    if(row.length>=128)throw new Error("表格列太多，请复制需要的产品列再粘贴。")
    row.push(field.trim());field="";closed=false
  }
  text+="\n"
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(inside){
      if(ch==='"'){
        if(text[i+1]==='"'){field+='"';i++}
        else{inside=false;closed=true}
      }else field+=ch
    }else if(ch===delimiter)put()
    else if(ch==="\n"||ch==="\r"){
      put()
      row.sourceLine=line++
      if(row.some(Boolean))rows.push(row)
      if(rows.length>2001)throw new Error("一次最多导入 2,000 行。")
      row=[]
      if(ch==="\r"&&text[i+1]==="\n")i++
    }else if(ch==='"'&&!field&&!closed)inside=true
    else if(closed||ch==='"')throw new Error("CSV 引号格式有误。")
    else field+=ch
  }
  if(inside)throw new Error("CSV 引号未闭合。")
  return rows
}

export function preview(input,products){
  const [header,...rows]=typeof input==="string"?csvRows(input):input
  const keys=["货号","产品名称","价格","规格","出图备注"]
  const aliases=new Map([
    ["商品货号","货号"],["产品货号","货号"],["商品编码","货号"],["产品编码","货号"],["商品编号","货号"],["产品编号","货号"],["SKU","货号"],
    ["品名","产品名称"],["名称","产品名称"],["商品名称","产品名称"],["产品名","产品名称"],["商品名","产品名称"],["产品","产品名称"],
    ["零售价","价格"],["零售价格","价格"],["售价","价格"],["单价","价格"],["销售价","价格"],
    ["产品规格","规格"],["商品规格","规格"],["备注","出图备注"]
  ])
  const fields=(header||[]).map(h=>{
    const clean=h.replace(/\s/g,"").toUpperCase().replace(/[(（](?:元|必填|选填)[)）]$/,"")
    return aliases.get(clean)||clean
  })
  const missing=keys.slice(0,3).filter(k=>!fields.includes(k))
  if(missing.length)throw new Error("首行缺少"+missing.join("、")+"。请带上表头，或使用产品导入模板。")
  const repeat=keys.find(k=>fields.indexOf(k)!==fields.lastIndexOf(k))
  if(repeat)throw new Error("表头中的“"+repeat+"”有多列，请只保留一列。")
  if(!rows.length)throw new Error("没有可导入的产品。")
  if(rows.length>2000)throw new Error("一次最多导入 2,000 行。")
  const existing=new Map(products.map(p=>[p.sku,p])),seen=new Set()
  const result=rows.flatMap((values,n)=>{
    const fail=msg=>{throw new Error("第 "+(values.sourceLine||n+2)+" 行 · "+msg)}
    if(values.some((v,i)=>v&&!fields[i]))fail("有内容的列缺少表头，请核对列数或分隔符。")
    const get=name=>{
      const col=fields.indexOf(name)
      return col<0?undefined:values[col]??""
    }
    if(!keys.some(k=>get(k)))return []
    const sku=get("货号"),name=get("产品名称"),before=existing.get(sku)
    let price=get("价格").replace(/^[¥￥]\s*/,"").replace(/\s*元$/,"")
    if(/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(price))price=price.replaceAll(",","")
    const note=get("出图备注")??before?.note??"",spec=get("规格")??before?.spec??""
    if(!sku||!name)fail(!sku?"请填写货号。":"请填写产品名称。")
    if(/^\d+(?:\.\d+)?[eE][+-]\d+$/.test(sku)||sku.startsWith("="))fail("货号可能已被自动转换，请按文本格式填写。")
    if(sku.length>40||name.length>80||spec.length>48||note.length>120||
       [sku,name,spec,note].some(s=>/[\x00-\x1f\x7f]/.test(s)))fail("文本过长或含换行等特殊字符。")
    if(!/^\d{1,6}(\.\d{1,2})?$/.test(price))fail("价格应为 0 至 999999.99 元，最多两位小数。")
    if(seen.has(sku))fail("货号 "+sku+" 重复，请合并或更换货号。")
    seen.add(sku)
    const data={sku,name,price,note,spec}
    if(before)Object.assign(data,{id:before.id,version:before.version,active:!!before.active})
    const action=!before?"新增":before.name!==name||before.spec!==spec||before.note!==note||
      before.cents!==Math.round(Number(price)*100)?"更新":"不变"
    return {action,data,before}
  })
  if(!result.length)throw new Error("没有可导入的产品。")
  result.ignored=header.filter((h,i)=>h&&!keys.includes(fields[i]))
  return result
}

export async function api(route,params={},body){
  if(route==="daily"||route==="history"){
    if((route==="daily"&&(!params.start||!params.end))||(params.start&&params.end&&params.start>params.end))
      throw new Error("请检查起止日期。")
    const result=await readOrders(params)
    if(route==="daily")result.report=report(result.orders)
    return result
  }
  if(route==="import" && (body.csv!==undefined||body.table!==undefined)){
    const {products}=await rpc("catalog")
    return {plan:preview(body.table??body.csv,products)}
  }
  return rpc(route,body||params)
}
