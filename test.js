const test=require('node:test'),assert=require('node:assert/strict')
const {id,ZeroHash}=require('ethers')
const open=require('./chain')

test('Ledger',async t=>{
  const {rpc,ledger:L,signers,provider}=await open()
  t.after(()=>rpc.disconnect())
  const [W,R,A]=signers.map(s=>L.connect(s))
  const day=86400
  const results=[]
  async function check(title,contract,fn,args,expected){
    await t.test(title,async()=>{
      const before=await L.count()
      let result
      if(typeof expected==='string'){
        await assert.rejects(contract[fn].staticCall(...args),err=>err.reason===expected)
        assert.equal(await L.count(),before)
        result={error:expected}
      }else{
        const receipt=await (await contract[fn](...args)).wait()
        const event=L.interface.parseLog(receipt.logs[0]).args
        assert.equal(event.actor,contract.runner.address)
        assert.equal(Number(event.action),expected[0])
        assert.equal(Number(event.reason),expected[1])
        assert.equal(Number(await L.status(event.id)),expected[2])
        assert.equal(await L.count(),before+(fn==='register'?1n:0n))
        if(fn==='register'){
          assert.equal(await L.lookup(args[0]),event.id)
          const r=await L.records(event.id)
          assert.equal(r.expires-r.created,BigInt(args[3]))
          assert.equal(r.commitment,args[0])
        }
        result={gas:Number(receipt.gasUsed),block:receipt.blockNumber,tx:receipt.hash,id:Number(event.id),state:expected[2]}
      }
      results.push({title,role:[W,R,A].indexOf(contract),fn,args,...result})
    })
  }
  const reg=(name,key,level,purpose,ttl,expected,auth=true,who=W)=>
    check(name,who,'register',[key?id(key):ZeroHash,level,purpose,ttl,auth],expected)
  const ok=[1,0,1]
  await reg('复核员越权登记','a',1,1,day,'writer',true,R)
  await reg('审计员越权登记','a',1,1,day,'writer',true,A)
  await reg('空承诺值','',1,1,day,'commitment')
  await reg('缺少授权声明','a',1,1,day,'authorization',false)
  for(const p of [0,4])await reg('用途越界 '+p,'a',1,p,day,'purpose')
  for(const l of [0,4])await reg('分级越界 '+l,'a',l,1,day,'level')
  await reg('不足一天','a',1,1,day-1,'duration')
  await reg('敏感分析限制','a',3,3,day,'restricted analysis')
  for(const [l,max] of [[1,365],[2,90],[3,30]]){
    await reg('期限超出一秒 '+l,'k'+l,l,2,max*day+1,'duration')
    await reg('期限恰好达到上限 '+l,'k'+l,l,2,max*day,ok)
  }
  await reg('相同承诺重新申报','k1',2,1,day,'commitment')
  await reg('最低期限','m',1,3,day,ok)
  await reg('待审到期样本','n',2,1,day,ok)
  const decide=(name,c,i,b,r,out)=>check(name,c,'decide',[i,b,r],out)
  const revoke=(name,c,i,r,out)=>check(name,c,'revoke',[i,r],out)
  const inspect=(name,c,i,k,out)=>check(name,c,'inspect',[i,id(k)],out)
  await decide('登记员自审',W,1,true,0,'reviewer')
  await decide('审计员代审',A,1,true,0,'reviewer')
  await decide('未知编号审批',R,99,true,0,'pending')
  await decide('通过时附带否定原因',R,1,true,1,'reason')
  await decide('驳回缺少原因',R,2,false,0,'reason')
  await revoke('未批准先撤销',R,1,1,'approved')
  await inspect('未知编号核验',A,99,'k1','missing')
  await inspect('复核员代验',R,1,'k1','auditor')
  await inspect('待审原件一致',A,1,'k1',[5,1,1])
  await decide('正式通过',R,1,true,0,[2,0,2])
  await decide('重复裁决',R,1,false,1,'pending')
  await inspect('通过后原件一致',A,1,'k1',[5,2,2])
  await inspect('通过后文件变化',A,1,'changed',[6,2,2])
  await revoke('登记员越权撤销',W,1,1,'reviewer')
  await revoke('撤销原因越界',R,1,4,'reason')
  await revoke('授权终止',R,1,3,[4,3,4])
  await revoke('重复撤销',R,1,2,'approved')
  await inspect('撤销后保留历史核验',A,1,'k1',[5,4,4])
  await decide('依据不足驳回',R,2,false,1,[3,1,3])
  await decide('驳回后重新批准',R,2,true,0,'pending')
  await inspect('驳回件核验',A,2,'k2',[5,3,3])
  await decide('短期批准',R,4,true,0,[2,0,2])
  const expiry=Number((await L.records(4)).expires)
  for(const offset of [-1,0,1]){
    await rpc.request({method:'evm_mine',params:[expiry+offset]})
    assert.equal((await provider.getBlock('latest')).timestamp,expiry+offset)
    assert.equal(Number(await L.status(4)),offset<0?2:5)
  }
  await rpc.request({method:'evm_increaseTime',params:[day]})
  await rpc.request({method:'evm_mine',params:[]})
  await decide('过期待审件',R,5,true,0,'pending')
  await revoke('过期已批件',R,4,3,'approved')
  await inspect('过期件仍可比对',A,4,'m',[5,5,5])
  assert.equal(await L.status(1),4n)
  assert.equal(await L.status(2),3n)
  assert.equal(await L.status(3),1n)
  assert.equal((await L.queryFilter(L.filters.Trace())).length,results.filter(x=>x.tx).length)
  if(process.env.RESULTS)require('node:fs').writeFileSync(process.env.RESULTS,JSON.stringify(results,null,2))
})
