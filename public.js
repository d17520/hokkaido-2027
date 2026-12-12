const $=id=>document.getElementById(id)
const device=localStorage.hkDevice ||=random(8)
const prefix='hkPublic1:',sockets=new Set(),lastSent=new Map(),archived=new Map()
let gitRead=false,gitBusy=false,started=false
function showState(){
 let pending=0,waiting=0
 for(const x of cache.values()){
  if(x.pending)pending++
  if(newer(x,archived.get(x.id)))waiting++
 }
 $('sync').textContent=(sockets.size?'即時連線中':'中繼站連線中')+' · 每 10 秒檢查'+(pending?' · '+pending+' 筆待傳':'')+' · '+(!gitRead?'GitHub 尚未讀取':waiting?waiting+' 筆待 GitHub 存檔':'與 GitHub 存檔一致')
}
function keep(id,x){
 if(!clean(x))throw Error('資料格式不符')
 localStorage.setItem(prefix+id,JSON.stringify(x))
 cache.set(id,x);showState()
}
function save(id,data){
 const x={id,t:Math.max(Date.now(),(cache.get(id)?.t||0)+1),source:device,data,pending:true}
 if(!clean(x)){alert('內容過長或格式不符，未儲存');throw Error('Invalid record')}
 keep(id,x);publish(x)
}
function publish(x){
 if(!sockets.size||cache.get(x.id)!==x||!x.pending)return
 const now=Math.floor(Date.now()/1000)
 if(lastSent.get(x.id)===now){setTimeout(()=>publish(x),1100);return}
 lastSent.set(x.id,now)
 const e=NostrTools.finalizeEvent({kind:30078,created_at:now,tags:[['d',x.id+'-'+device]],content:JSON.stringify(clean(x))},signingKey)
 x.event=e.id
 for(const ws of sockets)if(ws.readyState===1)ws.send(JSON.stringify(['EVENT',e]))
}
function merge(x){
 if(!x||!newer(x,cache.get(x.id)))return
 keep(x.id,x);render(x.id)
}
async function readGit(){
 if(gitBusy)return
 gitBusy=true
 try{
 const r=await fetch('https://raw.githubusercontent.com/d17520/hokkaido-2027/main/trip-data.json?tick='+Math.floor(Date.now()/10000),{cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)})
 if(!r.ok)throw Error()
 const rows=await r.json()
 for(const row of rows){
  const x=clean(row)
  if(x){archived.set(x.id,x);merge(x)}
 }
 gitRead=true
 }catch{gitRead=false}
 finally{gitBusy=false;showState()}
}
function connect(host){
 const ws=new WebSocket('wss://'+host)
 const timer=setTimeout(()=>{if(!sockets.has(ws))ws.close()},20000)
 ws.onopen=()=>request(ws)
 ws.onmessage=m=>{
 try{
 const [type,id,arg]=JSON.parse(m.data)
 if(type==='EVENT')merge(decode(arg))
 if(type==='EOSE'&&!sockets.has(ws)&&ws.readyState===1){
  sockets.add(ws);showState()
  for(const x of cache.values())if(x.pending)publish(x)
 }
 if(type==='OK'&&arg)for(const x of cache.values())if(x.event===id&&x.pending){x.pending=false;keep(x.id,x)}
 if(type==='CLOSED')ws.close()
 }catch{}
 }
 ws.onclose=()=>{clearTimeout(timer);sockets.delete(ws);showState();setTimeout(()=>connect(host),10000)}
}
function refresh(){
 if(document.hidden)return
 readGit()
 for(const ws of sockets)if(ws.readyState===1)request(ws,Math.floor(Date.now()/1000)-120)
 for(const x of cache.values())if(x.pending)publish(x)
}
function oldTrips(){
 if(!$('imports'))return
 const groups=new Map()
 for(const k of Object.keys(localStorage)){
  if(!/^hk3:[a-f0-9]{64}:/.test(k))continue
  const key=k.split(':')[1],x=clean(JSON.parse(localStorage[k]))
  if(!x||x.data===null||x.data==='')continue
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(x)
 }
 for(const [key,rows] of groups){
 const box=document.createElement('details'),head=document.createElement('summary')
 head.textContent=(key===localStorage.hkRoom?'上次旅程':'舊旅程')+' · '+rows.length+' 筆（點開選擇）'
 box.append(head)
 const picks=rows.map(x=>{
 const label=document.createElement('label'),input=document.createElement('input')
 input.type='checkbox'
 const names={name:'旅伴',note:'備忘錄',bill:'分帳',stay:'住宿'}
 label.append(input,' '+names[x.id.slice(0,4)]+' '+JSON.stringify(x.data))
 label.style.overflowWrap='anywhere';box.append(label)
 return input
 })
 const btn=document.createElement('button')
 btn.textContent='公開匯入勾選的資料'
 btn.onclick=()=>{
 const selected=rows.filter((x,i)=>picks[i].checked)
 if(!selected.length)return alert('請先勾選項目')
 if(!confirm('將 '+selected.length+' 筆資料公開到中繼站和 GitHub，任何人都能查看，並會覆寫相同欄位。確定公開？'))return
 selected.forEach(x=>save(x.id,x.data));render();picks.forEach(p=>p.checked=false)
 }
 box.append(btn);$('imports').append(box)
 }
 if(!groups.size)$('imports').textContent='此瀏覽器沒有舊旅程，請在原裝置匯入。'
}
function start(){
 if(started)return
 started=true
 if(location.hash.length===65)history.replaceState(null,'',location.pathname)
 for(const k of Object.keys(localStorage))if(k.startsWith(prefix)){
 const x=JSON.parse(localStorage[k]);if(clean(x))cache.set(x.id,x)
 }
 render();showState();oldTrips();readGit()
 for(const host of hosts)connect(host)
 window.addEventListener('storage',e=>{if(e.key?.startsWith(prefix)&&e.newValue)merge(clean(JSON.parse(e.newValue)))})
 setInterval(refresh,10000)
 document.addEventListener('visibilitychange',refresh)
 window.addEventListener('online',refresh)
}
