const fs=require('node:fs'), http=require('node:http'), crypto=require('node:crypto')
const open=require('./chain')
const port=Number(process.env.PORT||3080)
const dir=process.env.LEDGER_DIR||__dirname+'/data'
const roles=['登记员','复核员','审计员']
async function start(){
  fs.mkdirSync(dir,{recursive:true})
  const {ledger,signers,rpc,provider}=await open(dir)
  const keys=roles.map(()=>crypto.randomBytes(18).toString('hex'))
  const base='http://127.0.0.1:'+port
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    res.setHeader('X-Content-Type-Options','nosniff')
    const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
    try{
      if(req.headers.host!=='127.0.0.1:'+port || (req.headers.origin && req.headers.origin!==base))return send(403,{})
      const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']}
      if(req.method==='GET' && Object.hasOwn(files,req.url)){
        const [name,mime]=files[req.url]
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'})
        return res.end(fs.readFileSync(__dirname+'/public/'+name))
      }
      const role=keys.indexOf(req.headers.authorization)
      if(role<0)return send(401,{error:'角色口令无效，请查看启动终端'})
      if(req.method==='GET' && req.url==='/api'){
        // Use a single block for a consistent read across calls.
        const blockTag=await provider.getBlockNumber()
        const logs=await ledger.queryFilter(ledger.filters.Trace(),0,blockTag)
        const events=logs.map(e=>({id:Number(e.args.id),actor:e.args.actor,action:Number(e.args.action),
          reason:Number(e.args.reason),time:Number(e.args.time),tx:e.transactionHash,block:e.blockNumber}))
        const rows=[]
        for(let id=Number(await ledger.count({blockTag}));id>0;id--){
          const r=await ledger.records(id,{blockTag})
          rows.push({id,hash:r.commitment,level:Number(r.level),purpose:Number(r.purpose),
            created:Number(r.created),expires:Number(r.expires),state:Number(await ledger.status(id,{blockTag}))})
        }
        return send(200,{role,roles,address:ledger.target,blockTag,rows,events})
      }
      if(req.method!=='POST'||req.url!=='/api'||req.headers['content-type']!=='application/json')return send(400,{})
      let raw=''
      for await(const chunk of req){raw+=chunk;if(raw.length>2048)return send(413,{})}
      const {op,id,hash,level,purpose,days,authorized,reason}=JSON.parse(raw)
      const c=ledger.connect(signers[role])
      const validHash=typeof hash==='string'&&/^0x[0-9a-f]{64}$/.test(hash)
      let tx
      if(op==='register' && validHash && [level,purpose,days].every(Number.isSafeInteger) && authorized===true)
        tx=await c.register(hash,level,purpose,days*86400,true)
      else if(Number.isSafeInteger(id)&&id>0){
        if(op==='inspect'&&validHash)tx=await c.inspect(id,hash)
        if(op==='approve')tx=await c.decide(id,true,0)
        if(op==='reject')tx=await c.decide(id,false,reason)
        if(op==='revoke')tx=await c.revoke(id,reason)
      }
      if(!tx)return send(400,{error:'检查字段及授权声明'})
      const receipt=await tx.wait()
      const e=c.interface.parseLog(receipt.logs[0])
      send(200,{id:Number(e.args.id),action:Number(e.args.action),state:Number(e.args.reason),tx:receipt.hash})
    }catch{send(400,{error:'操作未确认，请刷新台账并检查权限、状态、期限及用途'})}
  })
  server.listen(port,'127.0.0.1',()=>{console.log(base);roles.forEach((r,i)=>console.log(r,keys[i]))})
  const tick=setInterval(()=>rpc.request({method:'evm_mine',params:[]}).catch(console.error),60000)
  process.once('SIGINT',()=>{clearInterval(tick);server.close(()=>rpc.disconnect())})
}
start().catch(e=>{console.error(e);process.exitCode=1})
