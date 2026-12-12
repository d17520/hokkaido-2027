const $=id=>document.getElementById(id)
const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const bytes=h=>Uint8Array.from(h.match(/../g),b=>parseInt(b,16))
const valid=x=>/^[0-9a-f]{64}$/.test(x)
const hash=location.hash.slice(1), previous=localStorage.hkRoom
if(hash&&!valid(hash)) throw Error($('sync').textContent='邀請連結不完整，請重新開啟。')
const room=hash||(valid(previous)?previous:random(32))
const remembered=new Set(JSON.parse(localStorage.hkKnownRooms||'[]').filter(valid))
for(const k of Object.keys(localStorage))if(/^hk3:[0-9a-f]{64}:/.test(k))remembered.add(k.split(':')[1])
if(valid(previous))remembered.add(previous)
remembered.add(room)
localStorage.hkKnownRooms=JSON.stringify([...remembered])
localStorage.hkRoom=room
history.replaceState(null,'',location.pathname)
function switchRoom(key){
 if(!valid(key))return
 if(key===room){$('info').textContent='已在這個旅程中。';return}
 if(!confirm('要切換到旅程 '+codeFor(key)+' 嗎？原資料會保留在本機，不會自動合併。'))return
 localStorage.hkRoom=key
 location.reload()
}
function codeFor(k){return NostrTools.getPublicKey(bytes(k)).slice(0,8).toUpperCase()}
$('roomLabel').textContent='旅程碼　'+codeFor(room)
$('join').onclick=()=>{
 const raw=prompt('請貼上同行者複製的完整邀請連結（含 # 後的內容）')
 if(!raw)return
 try{
  const u=new URL(raw.trim())
  if(u.origin===location.origin&&['notes.html','split.html','stays.html'].some(f=>u.pathname===new URL(f,location.href).pathname)&&valid(u.hash.slice(1)))return switchRoom(u.hash.slice(1))
 }catch{}
 $('info').textContent='連結不完整。請使用「複製旅程邀請連結」，不要複製網址列。'
}
function checkRoom(){
 if(valid(localStorage.hkRoom)&&localStorage.hkRoom!==room){
  $('sync').textContent='其他分頁已切換旅程，請重新整理此頁。'
  return false
 }
 return true
}
window.addEventListener('hashchange',()=>{if(valid(location.hash.slice(1)))location.reload()})
window.addEventListener('pageshow',checkRoom)
window.addEventListener('storage',e=>{if(e.key==='hkRoom')checkRoom()})
for(const k of remembered)if(k!==room){
 const count=Object.keys(localStorage).filter(key=>key.startsWith('hk3:'+k+':')&&JSON.parse(localStorage[key]).data!=null).length
 if(!count)continue
 const btn=document.createElement('button')
 btn.className='alt';btn.style.marginTop='10px'
 btn.textContent='切回 '+codeFor(k)+'（本機 '+count+' 筆）'
 btn.onclick=()=>switchRoom(k)
 $('rooms').append(btn)
}
$('retry').onclick=()=>{resend();$('info').textContent='已要求重新同步，請讓兩支手機保持連線。'}
$('invite').onclick=async()=>{
 if(!checkRoom())return;const link=new URL(location.pathname+'#'+room,location.href).href
 try{await navigator.clipboard.writeText(link);$('info').textContent='連結已複製，請私下傳給另外兩位旅伴。請保持此頁開啟直到待傳資料送出。';resend()}
 catch{prompt('請複製邀請連結',link)}
}
const prefix='hk3:'+room+':', cache=new Map(), sockets=new Set(), ready=new Set()
const device=localStorage.hkDevice ||=random(8)
const secret=bytes(room), pub=NostrTools.getPublicKey(secret)
const enc=new TextEncoder()
const aes=crypto.subtle.digest('SHA-256',enc.encode('hokkaido:'+room)).then(k=>crypto.subtle.importKey('raw',k,'AES-GCM',false,['encrypt','decrypt']))
const value=(id,fallback)=>cache.get(id)?.data??fallback
function status(){
 if(!checkRoom())return;const n=[...cache.values()].filter(x=>x.pending).length
 $('sync').textContent=n?'已存本機 · '+n+' 筆等待同步':ready.size?'已連線 · 本機 '+[...cache.values()].filter(x=>x.data!=null).length+' 筆 · 請比對旅程碼':'本機模式 · 正在連線'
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
 tags:[['d',x.id+'-'+(x.source===device?device:'copy-'+device)]],content:hex(iv)+hex(new Uint8Array(cipher))},secret)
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
function resend(){
 for(const ws of sockets)if(ws.readyState===1)ws.send(JSON.stringify(['REQ','trip',{authors:[pub],kinds:[30078],limit:2000}]))
 let offset=0
 for(const x of cache.values()){
  if(x.pending){publish(x);continue}
  const copy={...x,pending:true}
  keep(x.id,copy)
  setTimeout(()=>publish(copy),offset)
  offset+=450
 }
}
function start(){
 for(const key of Object.keys(localStorage))if(key.startsWith(prefix))cache.set(key.slice(prefix.length),JSON.parse(localStorage[key]))
 render();status()
 for(const h of ['relay.damus.io','nos.lol','relay.primal.net'])connect(h)
 setInterval(()=>{for(const x of cache.values())if(x.pending)publish(x)},15000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&checkRoom())for(const ws of sockets)if(ws.readyState===1)ws.send(JSON.stringify(['REQ','trip',{authors:[pub],kinds:[30078],limit:2000}]))})
}


