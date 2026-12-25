const fs = require('node:fs')
const solc = require('solc')
const ganache = require('ganache')
const {BrowserProvider, ContractFactory, Contract, Wallet} = require('ethers')

module.exports = async function open(dir) {
  const source = fs.readFileSync(__dirname+'/Ledger.sol','utf8')
  const output = JSON.parse(solc.compile(JSON.stringify({
    language:'Solidity', sources:{'Ledger.sol':{content:source}},
    settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},
      outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}
  })))
  if (!output.contracts) throw Error(JSON.stringify(output.errors))
  const {abi,evm} = output.contracts['Ledger.sol'].Ledger
  const path = dir+'/chain.json'
  const stored = dir && fs.existsSync(path) && JSON.parse(fs.readFileSync(path))
  const mnemonic = stored ? stored.mnemonic : Wallet.createRandom().mnemonic.phrase
  const rpc = ganache.provider({
    logging:{quiet:true},wallet:{mnemonic,totalAccounts:3},
    ...(dir ? {database:{dbPath:dir+'/blocks'}} : {})
  })
  const provider = new BrowserProvider(rpc,undefined,{cacheTimeout:-1})
  provider.pollingInterval=80
  const signers = await Promise.all([0,1,2].map(i=>provider.getSigner(i)))
  let ledger
  if(stored){
    if(stored.source!==source || await provider.getCode(stored.address)==='0x')
      throw Error('合约源码或链数据不匹配，请检查 data 备份')
    ledger = new Contract(stored.address,abi,signers[0])
  } else {
    ledger = await new ContractFactory(abi,evm.bytecode.object,signers[0])
      .deploy(signers[1].address,signers[2].address)
    await ledger.waitForDeployment()
    if(dir) fs.writeFileSync(path,JSON.stringify({address:ledger.target,mnemonic,source}),{mode:0o600})
  }
  return {rpc,ledger,signers,provider}
}
