import {report} from "./business.js?v=manual-4"

// Minimal uncompressed ZIP for OOXML. Use inlineStr for all user-supplied text,
// even when it resembles a number, hyperlink or formula.
const enc=new TextEncoder()
const crcTable=Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)
  return value
})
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
    let crc=0xffffffff
    for(const b of data)crc=(crc>>>8)^crcTable[(crc^b)&255]
    const info=[20,0x800,0,0,33,[~crc],[data.length],[data.length],name.length,0]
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
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
const textCell=t=>String(t??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,"")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
const col=i=>String.fromCharCode(i+65)
function sheet(header,values){
  const fields=header.split(" ")
  const widths={"提交时间":24,"订单号":24,"门店":22,"专版门店":22,"提交人":18,"货号":19,"产品名称":29,"规格":18,"出图备注":34,"出图风格":17,"内容版本数":16,"登录账号":18}
  const cols=fields.map((h,i)=>`<col min="${i+1}" max="${i+1}" width="${widths[h]||14}" customWidth="1"/>`).join("")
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
export function workbook(orders){
  const files={"xl/styles.xml":styles,"_rels/.rels":`<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`}
  const types=[`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/>`]
  const book=[`<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>`]
  const rels=[`<Relationships xmlns="${PKG}"><Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/>`]
  for(const [i,[name,headers,rows]] of exportData(orders).entries()){
    const id=i+1,path=`worksheets/sheet${id}.xml`
    types.push(`<Override PartName="/xl/${path}" ContentType="${TYPE}worksheet+xml"/>`)
    book.push(`<sheet name="${name}" sheetId="${id}" r:id="rId${id}"/>`)
    rels.push(`<Relationship Id="rId${id}" Type="${REL}/worksheet" Target="${path}"/>`)
    files["xl/"+path]=sheet(headers,rows)
  }
  files["[Content_Types].xml"]=types.join("")+"</Types>"
  files["xl/workbook.xml"]=book.join("")+"</sheets></workbook>"
  files["xl/_rels/workbook.xml.rels"]=rels.join("")+"</Relationships>"
  return zip(files)
}
