const $=id=>document.getElementById(id)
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
  $('desk').hidden=false;$('login').hidden=true
  $('identity').textContent=roles[role]+'　● 本地链'
  $('address').textContent='Ledger　'+address
  $('network').textContent='ETHEREUM　 /　 BLOCK '+blockTag
  $('title').textContent=historyMode?'审计轨迹':'存证台账'
  $('list').className=historyMode?'':'active';$('trace').className=historyMode?'active':''
  $('add').hidden=role!==0||historyMode
  $('stats').innerHTML=['存证总数','待复核','有效存证','核验不符'].map((x,i)=>'<div>'+x+'<b>'+[rows.length,rows.filter(r=>r.state===1).length,rows.filter(r=>r.state===2).length,events.filter(e=>e.action===6).length][i]+'</b></div>').join('')
  const q=$('search').value.trim().toLowerCase(),f=+$('filter').value
  const items=(historyMode?[...events].reverse():rows).filter(r=>(!f||f===(r.action||r.state))&&(!q||String(r.id)===q||(r.tx||r.hash).includes(q)))
  $('head').innerHTML='<tr>'+ (historyMode?['编号','操作','区块','交易哈希','时间','']:['编号','文件承诺值','分级','用途','有效期至','状态','']).map(t=>'<th>'+t+'</th>').join('')+'</tr>'
  $('body').innerHTML=items.map(r=>'<tr><td>#'+r.id+'</td>'+(historyMode?
    '<td><em class="s'+r.action+'a">'+actions[r.action]+'</em></td><td>'+r.block+'</td><td><code>'+short(r.tx)+'</code></td><td>'+date(r.time)+'</td>':
    '<td><code>'+short(r.hash)+'</code></td><td>'+levels[r.level]+'</td><td>'+purposes[r.purpose]+'</td><td>'+date(r.expires)+'</td><td><em class="s'+r.state+'">'+states[r.state]+'</em></td>')+
    '<td><button data-id="'+r.id+'">查看 →</button></td></tr>').join('')||'<tr><td colspan="7">暂无匹配记录</td></tr>'
}
function mode(h){
  historyMode=h;$('filter').innerHTML='<option value="0">全部'+(h?'操作':'状态')+'</option>'+options(h?actions:states,1)
  $('search').value='';render()
}
async function refresh(){
  try{data=await api();render()}catch(e){$('notice').textContent=e.message}
}
$('login').onsubmit=async e=>{
  e.preventDefault();key=$('key').value.trim();$('notice').textContent=''
  await refresh();if(data)mode(false)
}
$('exit').onclick=()=>location.reload()
$('refresh').onclick=refresh
$('list').onclick=()=>mode(false)
$('trace').onclick=()=>mode(true)
$('filter').onchange=$('search').oninput=render
$('export').onclick=()=>download('ledger-'+data.blockTag,data)
$('close').onclick=()=>dialog.close()
$('body').onclick=e=>{if(e.target.dataset.id)detail(+e.target.dataset.id)}
const file='<label>选择原件（仅在本机计算）<input id="file" type="file" required></label>'
function show(title,fields,button){
  $('error').textContent='';$('caption').textContent=title;$('fields').innerHTML=fields
  $('submit').hidden=!button;$('submit').textContent=button||'';dialog.showModal()
}
$('add').onclick=()=>{
  current=null
  show('新建存证',file+'<label>分级<select id="level">'+options(levels,1)+'</select></label><label>用途<select id="purpose">'+options(purposes,1)+'</select></label><label>期限（天）<input type="number" id="days" min="1" max="365" value="30" required></label><p>一般最多 365 天，内部 90 天，敏感 30 天且禁止分析。请保存下载的核验凭据。</p><label><input type="checkbox" required> 已核对处理依据并取得所需授权</label>','登记并下载凭据')
}
function detail(id){
  const r=current=data.rows.find(r=>r.id===id)
  let html='<p>'+states[r.state]+'　'+levels[r.level]+' / '+purposes[r.purpose]+'　到期 '+date(r.expires)+'</p><code>'+r.hash+'</code>',button
  if(data.role===1&&[1,2].includes(r.state)){
    html+='<label>复核决定<select id="decision">'+(r.state===1?'<option value="approve">通过</option><option value="reject">驳回</option>':'<option value="revoke">撤销</option>')+'</select></label><label>驳回或撤销原因（通过时忽略）<select id="reason">'+options(reasons,1)+'</select></label>'
    button='提交决定'
  }
  if(data.role===2){
    html+=file+'<label>登记凭据 JSON<input type="file" id="receipt" required></label>'
    button='核验并记录'
  }
  for(const e of data.events.filter(x=>x.id===id))html+='<article>'+actions[e.action]+'　'+date(e.time)+'<br>区块 '+e.block+'　'+(e.action>=5?'当时状态 '+states[e.reason]:'原因 '+reasons[e.reason])+'<br><code>'+e.actor+'<br>'+e.tx+'</code></article>'
  show('存证 #'+id,html,button)
}
const hex=a=>'0x'+Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('')
async function commitment(salt){
  const f=$('file').files[0]
  if(!f.size||f.size>32*1024*1024)throw Error('请选择非空且不超过 32 MiB 的文件')
  const bytes=new Uint8Array(32+f.size)
  bytes.set(salt);bytes.set(new Uint8Array(await f.arrayBuffer()),32)
  return hex(await crypto.subtle.digest('SHA-256',bytes))
}
$('edit').onsubmit=async e=>{
  e.preventDefault();$('submit').disabled=true
  try{
    let message
    if(!current){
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
    dialog.close();$('notice').textContent=message;await refresh()
  }catch(err){$('error').textContent=err.message}finally{$('submit').disabled=false}
}
