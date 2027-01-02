import {report} from "./business.js?v=table-6"

// Minimal uncompressed ZIP for OOXML. Use inlineStr for all user-supplied text,
// even when it resembles a number, hyperlink or formula.
const enc=new TextEncoder()
const crcTable=Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)
  return value
})
function checksum(data){
  let crc=0xffffffff
  for(const b of data)crc=(crc>>>8)^crcTable[(crc^b)&255]
  return (~crc)>>>0
}
function zip(files){
  const payload=[],directory=[]
  let offset=0,len=0
  const bytes=(...fields)=>{
    const buffer=new Uint8Array(fields.reduce((n,x)=>n+(Array.isArray(x)?4:2),0))
    const view=new DataView(buffer.buffer)
    let pos=0
    for(const field of fields){
      if(Array.isArray(field)){view.setUint32(pos,field[0],true);pos+=4}
      else {view.setUint16(pos,field,true);pos+=2}
    }
    return buffer
  }
  for(const [file,xml] of Object.entries(files)){
    const name=enc.encode(file),data=enc.encode(xml)
    const info=[20,0x800,0,0,33,[checksum(data)],[data.length],[data.length],name.length,0]
    const head=bytes([0x04034b50],...info)
    const entry=bytes([0x02014b50],20,...info,0,0,0,[0],[offset])
    payload.push(head,name,data)
    directory.push(entry,name)
    offset+=head.length+name.length+data.length
    len+=entry.length+name.length
  }
  const n=directory.length/2
  return new Blob([...payload,...directory,bytes([0x06054b50],0,0,n,n,[len],[offset],0)],
    {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})
}
const MAIN="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const REL="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const PKG="http://schemas.openxmlformats.org/package/2006/relationships"
const TYPE="application/vnd.openxmlformats-officedocument.spreadsheetml."
const styles=`<styleSheet xmlns="${MAIN}">
<fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFAF462E"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
const textCell=t=>String(t??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,"")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
const col=i=>String.fromCharCode(i+65)
function sheet(header,values,template){
  const fields=header.split(" ")
  const widths={"提交时间":24,"订单号":24,"门店":22,"专版门店":22,"提交人":18,"货号":19,"产品名称":29,"规格":18,"出图备注":34,"出图风格":17,"内容版本数":16,"登录账号":18}
  const cols=fields.map((h,i)=>{
    const style=template?` style="${h==="价格"?2:3}"`:""
    return `<col min="${i+1}" max="${i+1}" width="${widths[h]||14}" customWidth="1"${style}/>`
  }).join("")
  const rows=[fields,...values].map((r,n)=>{
    const cells=r.map((v,i)=>{
      const ref=col(i)+(n+1)
      if(typeof v==="number"){
        const money=fields[i]==="价格"
        return `<c r="${ref}" s="${money?2:0}"><v>${money?(v/100).toFixed(2):v}</v></c>`
      }
      return `<c r="${ref}" s="${n?0:1}" t="inlineStr"><is><t xml:space="preserve">${textCell(v)}</t></is></c>`
    })
    return `<row r="${n+1}" ht="${n?21:25}" customHeight="1">${cells.join("")}</row>`
  })
  return `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows.join("")}</sheetData><autoFilter ref="A1:${col(fields.length-1)}${rows.length}"/></worksheet>`
}
export function exportData(orders){
  const source="价格牌工作台"
  const details=[],groups=new Map()
  const active=orders.filter(o=>o.stage!=="已作废").sort((a,b)=>a.shop_id-b.shop_id||a.id-b.id)
  for(const o of active)for(const i of o.items){
    const fields=[i.sku,i.name,i.spec,i.cents,i.direction]
    const origin=i.manual?"门店手填":"产品库"
    details.push([o.shop,...fields,i.qty,o.style,i.note,o.number,o.author,o.created,o.stage,o.account==="免登录·未核验"?"免登录报单":"登录报单",o.account,origin])
    const key=JSON.stringify([o.style,o.style==="普通版"?"":o.shop,...fields,i.note,origin])
    groups.set(key,(groups.get(key)||0)+i.qty)
  }
  if(!details.length)throw new Error("没有可导出的有效订单。")
  const production=Array.from(groups,([k,qty])=>{
    const row=JSON.parse(k),origin=row.pop()
    return [...row,qty,source,origin]
  })
    .sort((a,b)=>a.slice(0,3).join().localeCompare(b.slice(0,3).join(),"zh-CN"))
  const totals=report(orders).products.map(i=>[i.sku,i.name,i.spec,i.shops,i.h,i.v,i.qty,i.variants,source,i.manual?"门店手填":"产品库",i.variants===1?i.cents:""])
  return [
    ["分拣明细","门店 货号 产品名称 规格 价格 方向 数量 出图风格 出图备注 订单号 提交人 提交时间 处理状态 数据来源 登录账号 产品来源",details],
    ["出图汇总","出图风格 专版门店 货号 产品名称 规格 价格 方向 出图备注 数量 数据来源 产品来源",production],
    ["产品合计","货号 产品名称 规格 门店数 横版 竖版 数量 内容版本数 数据来源 产品来源 价格",totals]
  ]
}
export function workbook(orders){return makeBook(exportData(orders))}
export function productTemplate(){
  return makeBook([["产品导入","货号 产品名称 规格 价格 出图备注",[]]],true)
}
function makeBook(sheets,template=false){
  const files={"xl/styles.xml":styles,"_rels/.rels":`<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`}
  const types=[`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/>`]
  const book=[`<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>`]
  const rels=[`<Relationships xmlns="${PKG}"><Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/>`]
  for(const [i,[name,headers,rows]] of sheets.entries()){
    const id=i+1,path=`worksheets/sheet${id}.xml`
    types.push(`<Override PartName="/xl/${path}" ContentType="${TYPE}worksheet+xml"/>`)
    book.push(`<sheet name="${name}" sheetId="${id}" r:id="rId${id}"/>`)
    rels.push(`<Relationship Id="rId${id}" Type="${REL}/worksheet" Target="${path}"/>`)
    files["xl/"+path]=sheet(headers,rows,template)
  }
  files["[Content_Types].xml"]=types.join("")+"</Types>"
  files["xl/workbook.xml"]=book.join("")+"</sheets></workbook>"
  files["xl/_rels/workbook.xml.rels"]=rels.join("")+"</Relationships>"
  return zip(files)
}

// Local import only. Read the workbook directory and the selected sheet, never
// execute formulas/macros or resolve external targets. Bound inflated bytes too.
function invalid(message="文件无法读取，请用 Excel 或 WPS 另存为 .xlsx，或直接粘贴表格。"){
  throw new Error(message)
}
function decode(data,encoding){return new TextDecoder(encoding,{fatal:true}).decode(data)}
function textSource(data){
  const bom=data[0]*256+data[1]
  const utf8Bom=bom===0xefbb&&data[2]===0xbf
  const formats=bom===0xfffe?["utf-16le"]:bom===0xfeff?["utf-16be"]:utf8Bom?["utf-8"]:["utf-8","gb18030"]
  for(const encoding of formats){
    try{
      const text=decode(data,encoding)
      if(text.includes("\0")||text.includes("\uFFFD"))continue
      const label=encoding==="gb18030"?"中文 CSV · GBK / GB18030":"文本表格 · "+encoding.toUpperCase()
      return {label,names:[],read:()=>text}
    }catch{}
  }
  invalid("无法识别文字编码。请直接上传 .xlsx，或从原表复制并粘贴。")
}
function zipReader(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const u16=off=>view.getUint16(off,true),u32=off=>view.getUint32(off,true)
  const entries=new Map()
  let end=bytes.length-22
  while(end>=0&&end>=bytes.length-65557){
    if(u32(end)===0x06054b50&&end+22+u16(end+20)===bytes.length)break
    end--
  }
  if(end<0||end<bytes.length-65557||u32(end+4)!==0||u16(end+8)!==u16(end+10))invalid()
  let at=u32(end+16)
  if(at+u32(end+12)!==end||u16(end+10)>2048)invalid()
  const boundary=at
  for(let i=0;i<u16(end+10);i++){
    if(at+46>end||u32(at)!==0x02014b50)invalid()
    const len=u16(at+28),next=at+46+len+u16(at+30)+u16(at+32)
    if(next>end||u16(at+8)&1)invalid()
    const path=decode(bytes.subarray(at+46,at+46+len),"utf-8")
    if(entries.has(path))invalid()
    entries.set(path,{size:u32(at+24),packed:u32(at+20),method:u16(at+10),crc:u32(at+16),off:u32(at+42)})
    at=next
  }
  if(at!==end)invalid()
  return async function read(path,optional=false){
    const entry=entries.get(path)
    if(!entry){if(optional)return null;invalid()}
    const {size,packed,method,crc,off}=entry
    if(size>8_000_000)invalid("工作表内容太大，请拆分表格或粘贴所需行。")
    if(off+30>boundary||u32(off)!==0x04034b50||u16(off+8)!==method||u16(off+6)&1)invalid()
    const start=off+30+u16(off+26)+u16(off+28)
    if(start+packed>boundary||decode(bytes.subarray(off+30,off+30+u16(off+26)),"utf-8")!==path)invalid()
    let data=bytes.subarray(start,start+packed)
    if(method===8){
      let inflate
      try{inflate=new DecompressionStream("deflate-raw")}
      catch{invalid("此浏览器无法解压 Excel，请用新版浏览器或粘贴表格。")}
      const stream=new Blob([data]).stream().pipeThrough(inflate).getReader()
      data=new Uint8Array(size)
      let cursor=0
      try{
        while(true){
          const {value,done}=await stream.read()
          if(done)break
          if(cursor+value.length>size){await stream.cancel();invalid()}
          data.set(value,cursor)
          cursor+=value.length
        }
        if(cursor!==size)invalid()
      }catch{invalid()}
    }else if(method!==0)invalid()
    if(data.length!==size||checksum(data)!==crc)invalid()
    const xml=decode(data,"utf-8")
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))invalid()
    const doc=new DOMParser().parseFromString(xml,"application/xml")
    if(doc.getElementsByTagName("parsererror").length)invalid()
    return doc
  }
}
const elements=(root,name)=>root?Array.from(root.getElementsByTagNameNS("*",name)):[]
const first=(root,name)=>root?.getElementsByTagNameNS("*",name)[0]
const attr=(el,name)=>el.getAttribute(name)||""
const richText=el=>elements(el,"t").filter(n=>n.parentElement.localName!=="rPh").map(n=>n.textContent).join("")
function cellValue(cell,strings,formats,ref){
  const type=attr(cell,"t"),value=first(cell,"v")?.textContent??""
  const reject=why=>invalid(ref+" "+why+"，请在原表复制后选“粘贴表格”。")
  if(first(cell,"f"))reject("含公式")
  if(type==="inlineStr")return richText(first(cell,"is"))
  if(type==="str"||value==="")return value
  if(type==="s"){
    if(!/^\d+$/.test(value)||strings[Number(value)]===undefined)invalid()
    return strings[Number(value)]
  }
  if(type&&type!=="n")reject("不是普通文本或数字")
  const fmt=formats[Number(attr(cell,"s"))]||""
  if(fmt==="date"||/[yd%]/i.test(fmt.replace(/"[^"]*"/g,"")))reject("使用了日期或百分比格式")
  if(!/^[+-]?\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(value)||!Number.isFinite(Number(value)))invalid()
  if(Math.abs(Number(value))>=1e15)reject("数字过长，货号请使用文本格式")
  if(/^\d+$/.test(value))return /^0{2,40}$/.test(fmt)?value.padStart(fmt.length,"0"):value
  const n=Number(value)
  const rounded=Math.round(n*100)/100
  return String(Math.abs(n-rounded)<=Number.EPSILON*Math.abs(n)*4?rounded:n)
}
function readSheet(doc,strings,formats){
  const rows=[]
  let last=0
  for(const row of elements(first(doc,"sheetData"),"row")){
    const line=Number(attr(row,"r"))||last+1
    last=line
    const values=[]
    let col=-1
    for(const cell of elements(row,"c")){
      const ref=attr(cell,"r"),m=/^([A-Z]{1,3})\d+$/.exec(ref)
      if(ref&&!m)invalid()
      const next=m?[...m[1]].reduce((k,ch)=>26*k+ch.charCodeAt(0)-64,0)-1:col+1
      if(next<=col)invalid()
      col=next
      const value=cellValue(cell,strings,formats,ref||"第 "+line+" 行").trim()
      if(!value)continue
      if(col>=128)invalid("请只保留产品资料列，或复制需要的区域再粘贴。")
      while(values.length<col)values.push("")
      values.push(value)
    }
    if(values.length){
      values.sourceLine=line
      rows.push(values)
      if(rows.length>2001)invalid("一次最多导入 2,000 行。")
    }
  }
  return rows
}
async function xlsxSource(bytes){
  const read=zipReader(bytes)
  const book=await read("xl/workbook.xml")
  const links=elements(await read("xl/_rels/workbook.xml.rels"),"Relationship")
  const sheets=elements(book,"sheet").filter(s=>!["hidden","veryHidden"].includes(attr(s,"state"))).map(s=>{
    const id=s.getAttributeNS(REL,"id")||attr(s,"r:id")
    const rel=links.find(n=>attr(n,"Id")===id&&attr(n,"Type").endsWith("/worksheet"))
    if(!rel||attr(rel,"TargetMode").toLowerCase()==="external")return null
    const path=attr(rel,"Target").replace(/^\/xl\//,"").replace(/^\.\//,"")
    if(!/^worksheets\/[^/\\:]+\.xml$/i.test(path))invalid()
    return {name:attr(s,"name"),path:"xl/"+path}
  }).filter(Boolean)
  if(!sheets.length)invalid("找不到可读取的工作表，请检查是否已隐藏。")
  const strings=elements(await read("xl/sharedStrings.xml",true),"si").map(richText)
  const styles=await read("xl/styles.xml",true)
  const masks=new Map(elements(styles,"numFmt").map(f=>[attr(f,"numFmtId"),attr(f,"formatCode")]))
  const formats=elements(first(styles,"cellXfs"),"xf").map(x=>{
    const id=attr(x,"numFmtId"),n=Number(id)
    if(n>=14&&n<=22||n>=27&&n<=36||n>=45&&n<=47||n>=50&&n<=58)return "date"
    return n===9||n===10?"%":masks.get(id)||""
  })
  return {label:"Excel",names:sheets.map(s=>s.name),read:async index=>readSheet(await read(sheets[index].path),strings,formats)}
}
export async function productFile(file){
  if(!file.size)invalid("文件是空的，请检查保存的表格。")
  if(file.size>5_000_000)invalid("文件超过 5 MB，请按产品分批导入。")
  const data=new Uint8Array(await file.arrayBuffer())
  if(/\.xls$/i.test(file.name)||data[0]===0xd0&&data[1]===0xcf)
    invalid("旧版 .xls 或加密文件请先用 Excel、WPS 打开，另存为未加密的 .xlsx，或粘贴表格。")
  if(/\.xlsx$/i.test(file.name)){
    try{return await xlsxSource(data)}
    catch(e){if(e instanceof TypeError||e instanceof RangeError)invalid();throw e}
  }
  if(!/\.(csv|tsv|txt)$/i.test(file.name))invalid("请选择 .xlsx 或 CSV 文件，也可以直接粘贴表格。")
  return textSource(data)
}
