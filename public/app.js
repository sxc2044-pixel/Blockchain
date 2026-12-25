const $=id=>document.getElementById(id)
const icons={
  book:'M4 4h16v16H4z M8 4v16 M11 9h6 M11 13h5',
  path:'M3 11a9 9 0 1 1 2 7 M3 4v7h6 M12 7v5l4 2',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z M8 12l3 3 5-6',
  arrow:'M4 12h16m-6-6 6 6-6 6',plus:'M4 12h16 M12 4v16',
  down:'M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5',
  exit:'M10 4H4v16h6 M9 12h12m-5-5 5 5-5 5',
  refresh:'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6 M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  copy:'M8 8h12v13H8z M4 16V3h12',
  box:'M12 2 2 7v10l10 5 10-5V7Z M2 7l10 5 10-5 M12 12v10',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
  warn:'M12 3 1 21h22Z M12 10v4m0 3v.3'
}
const icon=name=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
let page=1,timer
const size=12
function notify(message,warn=false){
  clearTimeout(timer)
  $('notice').className=warn?'warn':''
  $('notice').textContent=message
  timer=setTimeout(()=>$('notice').textContent='',5200)
}
const states=['不存在','待复核','已通过','已驳回','已撤销','已到期']
const levels=['','一般','内部','敏感'], purposes=['','履约','归档','分析']
const actions=['','登记','通过','驳回','撤销','核验一致','核验不符']
const reasons=['无','依据不足','用途变更','授权终止']
let key='',data,historyMode=false,current
const dialog=document.querySelector('dialog')
const date=t=>new Date(t*1000).toLocaleString('zh-CN',{hour12:false})
const short=s=>s.slice(0,12)+'…'+s.slice(-6)
const options=(a,n=0)=>a.map((v,i)=>i<n?'':'<option value="'+i+'">'+v+'</option>').join('')
function download(name,value){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
async function api(body){
  const r=await fetch('/api',{method:body?'POST':'GET',headers:{Authorization:key,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const result=await r.json()
  if(!r.ok)throw Error(result.error||'请求失败')
  return result
}
function render(){
  const {rows,events,blockTag,role,roles,address}=data
  $('desk').hidden=false
  $('gate').hidden=true
  $('identity').textContent=roles[role]
  $('identity').dataset.initial=roles[role][0]
  $('address').textContent=address
  $('network').textContent='区块高度  #'+blockTag
  $('title').textContent=historyMode?'审计轨迹':'存证台账'
  $('subtitle').textContent=historyMode?'操作记录':'存证记录'
  $('list').className=historyMode?'':'active'
  $('trace').className=historyMode?'active':''
  $('add').hidden=role!==0||historyMode
  $('search').placeholder=historyMode?'搜索编号或交易哈希':'搜索编号或承诺值'
  const q=$('search').value.trim().toLowerCase(),f=+$('filter').value
  const cards=[
    ['存证总数',rows.length,'box',0],['待复核',rows.filter(r=>r.state===1).length,'clock',1],
    ['有效存证',rows.filter(r=>r.state===2).length,'shield',2],['核验不符',events.filter(e=>e.action===6).length,'warn',6]
  ]
  $('stats').innerHTML=cards.map(([name,value,symbol,filter])=>
    '<button data-filter="'+filter+'" aria-pressed="'+(!q&&historyMode===(filter===6)&&f===filter)+'"><span>'+name+
    '<b>'+value+'</b></span><span class="tile">'+icon(symbol)+'</span></button>').join('')
  const items=(historyMode?[...events].reverse():rows).filter(r=>{
    if(f&&f!==(r.action||r.state))return false
    if(/^#?[0-9]+$/.test(q))return r.id===Number(q.replace('#',''))
    return (r.tx||r.hash).includes(q)
  })
  const total=Math.max(1,Math.ceil(items.length/size))
  page=Math.min(page,total)
  $('prev').disabled=page===1
  $('next').disabled=page===total
  $('pages').textContent=page+' / '+total
  $('count').textContent='共 '+items.length+' 条'+(historyMode?'事件':'存证')
  const titles=historyMode?['编号','操作','区块','交易哈希','时间','']:['编号','文件承诺值','分级','用途','有效期至','状态','']
  $('head').innerHTML='<tr>'+titles.map(t=>'<th>'+t+'</th>').join('')+'</tr>'
  const empty=q||f?['没有匹配的结果','请调整搜索内容或筛选条件。']:historyMode?
    ['暂无审计事件','登记、审批和核验完成后，操作将在这里显示。']:
    ['暂无存证记录',role===0?'点击右上方「新建存证」登记第一份文件。':'登记员提交存证后，请刷新台账。']
  $('body').innerHTML=items.slice((page-1)*size,page*size).map(r=>{
    const cells=historyMode?
      ['#'+r.id,'<em class="s'+r.action+'a">'+actions[r.action]+'</em>',r.block,'<code>'+short(r.tx)+'</code>',date(r.time)]:
      ['#'+r.id,'<code>'+short(r.hash)+'</code>',levels[r.level],purposes[r.purpose],date(r.expires),'<em class="s'+r.state+'">'+states[r.state]+'</em>']
    return '<tr>'+cells.map((v,i)=>'<td'+(i>1&&i<5?' data-label="'+titles[i]+'"':'')+'>'+v+'</td>').join('')+
      '<td><button data-id="'+r.id+'">详情 '+icon('arrow')+'</button></td></tr>'
  }).join('')||'<tr><td class="empty" colspan="7"><div class="tile">'+icon(q||f?'search':'book')+'</div>'+empty[0]+'<p>'+empty[1]+'</p></td></tr>'
}
$('prev').onclick=()=>{page--;render()}
$('next').onclick=()=>{page++;render()}
$('stats').onclick=e=>{
  const button=e.target.closest('[data-filter]')
  if(!button)return
  const f=button.dataset.filter
  mode(f==='6')
  $('filter').value=f
  render()
}
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(data.address);notify('合约地址已复制')}
  catch{notify('浏览器未允许复制，请手动选择合约地址',true)}
}
function mode(h){
  $('notice').textContent=''
  page=1;historyMode=h;$('filter').innerHTML='<option value="0">全部'+(h?'操作':'状态')+'</option>'+options(h?actions:states,1)
  $('search').value='';render()
}
async function refresh(){
  try{data=await api();render();return true}
  catch(e){notify(e.message,true);return false}
}
$('login').onsubmit=async e=>{
  e.preventDefault();key=$('key').value.trim();$('notice').textContent=''
  await refresh();if(data)mode(false)
}
$('exit').onclick=()=>location.reload()
$('refresh').onclick=refresh
$('list').onclick=()=>mode(false)
$('trace').onclick=()=>mode(true)
$('filter').onchange=$('search').oninput=()=>{page=1;render()}
$('export').onclick=()=>download('ledger-'+data.blockTag,data)
$('close').onclick=()=>dialog.close()
$('body').onclick=e=>{if(e.target.dataset.id)detail(+e.target.dataset.id)}
const file='<label>选择原件（仅在本机计算）<input id="file" type="file" required></label>'
function show(title,fields,button){
  $('notice').textContent='';$('error').textContent='';$('caption').textContent=title;$('fields').innerHTML=fields
  $('submit').hidden=!button;$('submit').textContent=button||'';dialog.showModal()
}
$('add').onclick=()=>{
  current=null
  show('新建存证',file+'<div class="pair"><label>分级<select id="level">'+options(levels,1)+'</select></label><label>用途<select id="purpose">'+options(purposes,1)+'</select></label></div><label>期限（天）<input type="number" id="days" min="1" max="365" value="30" required></label><p>一般最多 365 天，内部 90 天，敏感 30 天且禁止分析。请保存下载的核验凭据。</p><label><input type="checkbox" required> 已核对处理依据并取得所需授权</label>','登记并下载凭据')
}
function detail(id){
  const r=current=data.rows.find(r=>r.id===id)
  let html='<p>'+states[r.state]+'　'+levels[r.level]+' / '+purposes[r.purpose]+'　到期 '+date(r.expires)+'</p><code>'+r.hash+'</code>',button
  if(data.role===1&&[1,2].includes(r.state)){
    html+='<label>复核决定<select id="decision">'+(r.state===1?'<option value="approve">通过</option><option value="reject">驳回</option>':'<option value="revoke">撤销</option>')+'</select></label><label>处置原因<select id="reason">'+options(reasons,1)+'</select></label>'
    button='提交决定'
  }
  if(data.role===2){
    html+=file+'<label>登记凭据 JSON<input type="file" id="receipt" required></label>'
    button='核验并记录'
  }
  const events=data.events.filter(x=>x.id===id)
  html+='<section class="timeline"><h3>操作时间线 · '+events.length+'</h3>'
  for(const e of events){
    const note=e.action>=5?'当时状态 · '+states[e.reason]:e.reason?'原因 · '+reasons[e.reason]:''
    html+='<article><time>'+date(e.time)+'</time><strong>'+actions[e.action]+'</strong>'+
      '<p>区块 #'+e.block+(note?'　'+note:'')+'</p><details><summary>查看交易信息</summary>'+
      '操作地址<br><code>'+e.actor+'</code><br>交易哈希<br><code>'+e.tx+'</code></details></article>'
  }
  show('存证 #'+id,html+'</section>',button)
  if($('decision')){
    const sync=()=>$('reason').parentElement.hidden=$('decision').value==='approve'
    $('decision').onchange=sync
    sync()
  }
}
dialog.oncancel=e=>{if($('submit').disabled)e.preventDefault()}
const hex=a=>'0x'+Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('')
async function commitment(salt){
  const f=$('file').files[0]
  if(!f.size||f.size>32*1024*1024)throw Error('请选择非空且不超过 32 MiB 的文件')
  const bytes=new Uint8Array(32+f.size)
  bytes.set(salt);bytes.set(new Uint8Array(await f.arrayBuffer()),32)
  return hex(await crypto.subtle.digest('SHA-256',bytes))
}
$('edit').onsubmit=async e=>{
  e.preventDefault();$('submit').disabled=true;$('close').disabled=true
  try{
    let message
    if(!current){
      const max=[0,365,90,30][+$('level').value]
      if(+$('days').value>max)throw Error(levels[$('level').value]+'数据的期限不能超过 '+max+' 天，请调整期限。')
      if($('level').value==='3'&&$('purpose').value==='3')throw Error('敏感数据禁止用于分析，请核对处理用途。')
      const salt=crypto.getRandomValues(new Uint8Array(32))
      const hash=await commitment(salt)
      const result=await api({op:'register',hash,level:+$('level').value,purpose:+$('purpose').value,days:+$('days').value,authorized:true})
      download('receipt-'+result.id,{...result,salt:hex(salt),address:data.address,hash})
      message='已登记 #'+result.id+'，请妥善保管凭据。'
    }else if(data.role===2){
      const proof=JSON.parse(await $('receipt').files[0].text())
      if(proof.id!==current.id||proof.address!==data.address||proof.hash!==current.hash||!/^0x[0-9a-f]{64}$/.test(proof.salt))throw Error('凭据与存证不匹配')
      const hash=await commitment(new Uint8Array(proof.salt.slice(2).match(/../g).map(v=>parseInt(v,16))))
      const r=await api({op:'inspect',id:current.id,hash})
      message=actions[r.action]+'，链上状态为'+states[r.state]
    }else{
      await api({op:$('decision').value,id:current.id,reason:+$('reason').value})
      message='复核决定已上链'
    }
    const updated=await refresh()
    dialog.close()
    notify(message+(updated?'':'。台账未刷新，请检查连接后刷新。'),!updated||/不符|已撤销|已驳回|已到期/.test(message))
  }catch(err){$('error').textContent=err.message}finally{$('submit').disabled=false;$('close').disabled=false}
}
