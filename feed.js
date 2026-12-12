// Public event signing key identifies the shared feed. It confers no GitHub access.
const feedKey='d175202027abcd01'.repeat(4)
const hosts=['relay.damus.io','nos.lol','relay.primal.net']
const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const signingKey=Uint8Array.from(feedKey.match(/../g),b=>parseInt(b,16))
const author=NostrTools.getPublicKey(signingKey)
const cache=new Map()
const value=(id,fallback)=>cache.get(id)?.data??fallback
const textOK=(v,n)=>typeof v==='string'&&v.length<=n
function clean(x){
 if(!x||!Number.isSafeInteger(x.t)||x.t<1||x.t>Date.now()+60000||!textOK(x.source,16)||!/^[a-f0-9]{16}$/.test(x.source))return
 const {id,t,source,data:d}=x
 if(!textOK(id,32))return
 let data=null
 if(/^name[0-2]$/.test(id)&&textOK(d,16)&&d.trim())data=d
 else if(/^note[0-2]$/.test(id)&&textOK(d,5000))data=d
 else if(/^check[ABC]$/.test(id)&&Array.isArray(d)&&d.length<=100&&d.every(v=>v&&textOK(v.text,150)&&typeof v.done==='boolean'))data=d.map(({text,done})=>({text,done}))
 else if(/^(bill|stay)[a-f0-9]{24}$/.test(id)){
  if(d!==null){
   if(id.startsWith('bill')){
    if(!textOK(d.item,80)||!Number.isInteger(d.amount)||d.amount<1||d.amount>999999999||!['JPY','TWD'].includes(d.currency)||![0,1,2].includes(d.payer)||!Array.isArray(d.shares)||!d.shares.length||new Set(d.shares).size!==d.shares.length||!d.shares.every(i=>[0,1,2].includes(i)))return
    const {item,amount,currency,payer,shares}=d;data={item,amount,currency,payer,shares}
   }else{
    if(!textOK(d.hotel,200)||!textOK(d.address,350)||!textOK(d.url,2048)||!/^https:\/\/[\w.-]+\/[\w%.\/-]+$/.test(d.url)||![d.arrival,d.departure].every(a=>textOK(a,10)))return
    const {hotel,address,url,arrival,departure}=d;data={hotel,address,url,arrival,departure}
    if(Number.isInteger(d.price)&&d.price>0&&d.price<=999999999&&['JPY','TWD'].includes(d.unit)&&['night','total'].includes(d.basis))Object.assign(data,{price:d.price,unit:d.unit,basis:d.basis})
   }
  }
 }else return
 return {id,t,source,data}
}
function newer(a,b){return !b||a.t>b.t||(a.t===b.t&&a.source>b.source)}
function decode(e){
 if(!e||e.kind!==30078||e.pubkey!==author||!textOK(e.content,50000)||!NostrTools.verifyEvent(e))return
 return clean(JSON.parse(e.content))
}
function request(ws,since=0){
 ws.send(JSON.stringify(['REQ','hk2027',{authors:[author],kinds:[30078],since,limit:2000}]))
}
if(typeof module!=='undefined')module.exports={clean,decode,hosts,request,cache,newer}
