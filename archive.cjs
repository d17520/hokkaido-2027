const fs=require('node:fs')
global.NostrTools=require('node:vm').runInThisContext(fs.readFileSync('nostr.js','utf8')+'\nNostrTools')
const {clean,decode,hosts,request,cache,newer}=require('./feed.js')
const file='trip-data.json'
for(const row of JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))){
 const x=clean(row)
 if(!x)throw Error('Invalid saved row')
 cache.set(x.id,x)
}
let completed=0
function pull(host){
 return new Promise(resolve=>{
 const ws=new WebSocket('wss://'+host)
 const end=()=>{clearTimeout(timer);ws.close();resolve()}
 const timer=setTimeout(end,20000)
 ws.onopen=()=>request(ws)
 ws.onerror=()=>{clearTimeout(timer);resolve()}
 ws.onmessage=m=>{
 try{
 const [type,id,e]=JSON.parse(m.data)
 if(type==='EOSE'){completed++;end();return}
 if(type!=='EVENT')return
 const x=decode(e)
 if(x&&newer(x,cache.get(x.id))&&(cache.has(x.id)||cache.size<1900))cache.set(x.id,x)
 }catch{}
 }
 })
}
Promise.all(hosts.map(pull)).then(()=>{
 console.log('Relays read:',completed,'records:',cache.size)
 if(!completed)throw Error('No relay available')
 fs.writeFileSync(file,JSON.stringify([...cache.values()].sort((a,b)=>a.id.localeCompare(b.id)),null,2)+'\n')
})
