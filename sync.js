const $=id=>document.getElementById(id)
const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const bytes=h=>Uint8Array.from(h.match(/../g),b=>parseInt(b,16))
const valid=x=>/^[0-9a-f]{64}$/.test(x)
const hash=location.hash.slice(1), previous=localStorage.hkRoom
if(hash&&!valid(hash)) throw Error($('sync').textContent='邀請連結不完整，請重新開啟。')
const room=hash||(valid(previous)?previous:random(32))
localStorage.hkRoom=room
history.replaceState(null,'',location.pathname)
for(const a of document.querySelectorAll('nav a[href$=".html"]'))a.hash=room
$('invite').onclick=async()=>{
 const link=new URL('notes.html#'+room,location.href).href
 try{await navigator.clipboard.writeText(link);$('info').textContent='連結已複製，請私下傳給另外兩位旅伴。'}
 catch{prompt('請複製邀請連結',link)}
}
const prefix='hk3:'+room+':', cache=new Map(), sockets=new Set(), ready=new Set()
const device=localStorage.hkDevice ||=random(8)
const secret=bytes(room), pub=NostrTools.getPublicKey(secret)
const enc=new TextEncoder()
const aes=crypto.subtle.digest('SHA-256',enc.encode('hokkaido:'+room)).then(k=>crypto.subtle.importKey('raw',k,'AES-GCM',false,['encrypt','decrypt']))
const value=(id,fallback)=>cache.get(id)?.data??fallback
function status(){
 const n=[...cache.values()].filter(x=>x.pending).length
 $('sync').textContent=n?'已存本機 · '+n+' 筆等待同步':ready.size?'已同步 · 本機已備份':'本機模式 · 正在連線'
}
function keep(id,x){
 try{localStorage.setItem(prefix+id,JSON.stringify(x))}
 catch{alert('本機儲存失敗，請檢查可用空間。');throw Error('storage')}
 cache.set(id,x);status()
}
function save(id,data){
 const t=Math.max(Date.now(),(cache.get(id)?.t||0)+1)
 const x={id,t,data,source:device,pending:true}
 keep(id,x);publish(x)
}
const lastSent=new Map()
async function publish(x){
 if(cache.get(x.id)!==x||!x.pending)return
 const now=Math.floor(Date.now()/1000)
 if(lastSent.get(x.id)===now){setTimeout(()=>publish(x),1100);return}
 if(!sockets.size)return
 lastSent.set(x.id,now);const iv=crypto.getRandomValues(new Uint8Array(12))
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes,enc.encode(JSON.stringify({...x,pending:false})))
 if(cache.get(x.id)!==x)return
 const event=NostrTools.finalizeEvent({kind:30078,created_at:Math.floor(Date.now()/1000),
 tags:[['d',x.id+'-'+device]],content:hex(iv)+hex(new Uint8Array(cipher))},secret)
 x.event=event.id
 for(const ws of sockets)if(ws.readyState===1)ws.send(JSON.stringify(['EVENT',event]))
}
async function receive(e){
 if(e.pubkey!==pub||e.kind!==30078||!NostrTools.verifyEvent(e))return
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(e.content.slice(0,24))},await aes,bytes(e.content.slice(24)))
 const x=JSON.parse(new TextDecoder().decode(data)),old=cache.get(x.id)
 if(old&&(old.t>x.t||old.t===x.t&&old.source>=x.source))return
 keep(x.id,x);render(x.id)
}
function connect(host){
 const ws=new WebSocket('wss://'+host);setTimeout(()=>{if(!ready.has(ws))ws.close()},20000)
 let queue=Promise.resolve()
 ws.onopen=()=>ws.send(JSON.stringify(['REQ','trip',{authors:[pub],kinds:[30078],limit:2000}]))
 ws.onmessage=m=>{queue=queue.then(async()=>{
 const [type,id,arg]=JSON.parse(m.data)
 if(type==='EVENT')await receive(arg)
 if(type==='EOSE'&&ws.readyState===1){
  sockets.add(ws);ready.add(ws);status()
  for(const x of cache.values())if(x.pending)publish(x)
 }
 if(type==='OK'&&arg)for(const x of cache.values())if(x.event===id&&x.pending){x.pending=false;keep(x.id,x)}
 }).catch(console.warn)}
 ws.onclose=()=>{sockets.delete(ws);ready.delete(ws);status();setTimeout(()=>connect(host),10000)}
}
function start(){
 for(const key of Object.keys(localStorage))if(key.startsWith(prefix))cache.set(key.slice(prefix.length),JSON.parse(localStorage[key]))
 render();status()
 for(const h of ['relay.damus.io','nos.lol','relay.primal.net'])connect(h)
 setInterval(()=>{for(const x of cache.values())if(x.pending)publish(x)},15000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)for(const ws of sockets)if(ws.readyState===1)ws.send(JSON.stringify(['REQ','trip',{authors:[pub],kinds:[30078],limit:2000}]))})
}

