function dates(text){
 return Array.from(text.matchAll(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/g),m=>{
  const d=[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-')
  return isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)?d:''
 }).filter(Boolean)
}
function parseListing(input){
 try{
  const u=new URL(input),host=u.hostname,p=u.pathname.replace(/\/$/,'')
  if(!/^https?:$/.test(u.protocol)||u.username||u.password)return
  const booking=/(^|\.)booking\.com$/.test(host)
  const air=/(^|\.)airbnb\.(com|com\.tw|jp|com\.hk|co\.uk|com\.au|ca|cn|co\.kr|com\.sg|fr|de|tw)$/.test(host)
  const slug=booking&&p.match(/^\/hotel\/([a-z]{2})\/([\w%-]+)(?:\.[a-zA-Z-]+)?\.html$/)
  const id=air&&p.match(/^\/rooms\/(?:plus\/|luxury\/)?(\d+)$/)
  const short=(booking&&/^\/(?:Share-|share\/)[\w-]+$/i.test(p))||(air&&/^\/(?:l|h|s)\/[\w-]+$/.test(p))||(host==='abnb.me'&&/^\/[\w-]+$/.test(p))
  if(!slug&&!id&&!short)return
  const q=new URLSearchParams(u.search.slice(1).replaceAll(';','&'))
  const read=k=>dates(q.get(k)||q.get(k.replace('check','check_'))||['year','month','monthday'].map(a=>q.get(k+'_'+a)).join('-'))[0]||''
  const title=slug?decodeURIComponent(slug[2]).replace(/[-_]+/g,' ').replace(/\b[a-z]/g,x=>x.toUpperCase()):''
  return {platform:booking?'Booking.com':'Airbnb',url:slug?'https://www.booking.com'+p:id?'https://www.airbnb.com/rooms/'+id[1]:'https://'+host+p,
   title,arrival:read('checkin'),departure:read('checkout'),country:slug?.[1],short:!!short}
 }catch{}
}
function extract(text){
 const lines=text.split(/\n/).map(x=>x.trim()).filter(Boolean)
 const field=re=>lines.find(l=>re.test(l))?.replace(re,'').trim()||''
 const d=dates(text)
 return {hotel:field(/^(?:飯店名稱|住宿名稱|住宿名|旅館名稱|房源名稱|hotel|property|name)\s*[:：]\s*/i)||
 (lines[0]&&!/[:：]|入住|退房|地址|〒|https|\d{4}[-年/]/.test(lines[0])?lines[0]:''),
 address:field(/^(?:飯店地址|住宿地址|地址|所在地|address)\s*[:：]\s*/i)||lines.find(x=>/〒?\d{3}-\d{4}.*(?:日本|北海道)|^北海道.+[市郡町]/.test(x))||'',
 arrival:dates(field(/^(?:入住|check[ -]?in)/i))[0]||d[0],departure:dates(field(/^(?:退房|check[ -]?out)/i))[0]||d[1]}
}
function maps(hotel,address){
 const q=address||hotel
 return q?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q):''
}
function node(tag,text){const x=document.createElement(tag);x.textContent=text;return x}
function link(text,url){
 const a=node('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a
}
const keys=['hotel','address','arrival','departure']
let editing=null,version=0,delay
function preview(){
 const url=maps($('hotel').value.trim(),$('address').value.trim())
 $('preview').replaceChildren()
 if(url)$('preview').append(link($('address').value?'Google Maps 核對地址':'Google Maps 搜尋名稱',url))
}
async function lookup(x,v){
 if(x.short){
  $('hint').textContent='分享短網址未包含房源資料。請先開啟連結，改貼跳轉後的完整網址，或從訂房文字補填。'
  return
 }
 $('hint').textContent='正在查詢公開住宿資訊…'
 let title='',address=''
 try{
  if(x.title){
   const api=new URL('https://photon.komoot.io/api/')
   api.searchParams.set('q',x.title);api.searchParams.set('limit','5')
   if(x.country==='jp'){api.searchParams.set('lat','43.06');api.searchParams.set('lon','141.35')}
   const data=await (await fetch(api,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9500)})).json()
   const p=data.features.map(f=>f.properties).find(p=>p.countrycode?.toLowerCase()===x.country&&p.osm_key==='tourism'&&['hotel','hostel','guest_house','apartment','motel','chalet'].includes(p.osm_value)&&p.name&&(x.country!=='jp'||p.state==='北海道'))
   if(p){
    title=p.name
    if(p.street||p.locality)address=[p.postcode,p.state,p.city,p.district,p.locality,p.street,p.housenumber].filter(Boolean).join(' ')
   }
  }else{
   const api=new URL('https://api.microlink.io/')
   api.searchParams.set('url',x.url)
   api.searchParams.set('data.address.selector','[itemprop=address]')
   api.searchParams.set('data.address.attr','text')
   const {data}=await (await fetch(api,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})).json()
   if(data?.title&&!/^(?:Airbnb\b|Vacation Rentals|Access denied|Just a moment|Page not found|Error|Log in|Robot)/i.test(data.title)){
    title=data.title.replace(/\s*[-|·–]\s*Airbnb.*$/i,'')
    if(typeof data.address==='string')address=data.address.trim()
   }
  }
 }catch{}
 if(v!==version)return
 if(title&&$('hotel').value===x.title)$('hotel').value=title.slice(0,200)
 if(address&&!$('address').value)$('address').value=address.slice(0,350)
 $('hint').textContent=(title?'公開資料比對結果，請核對是否為同一房源。':'查無公開資料，請核對名稱或貼上訂房文字。')+
 (address?'地址可能缺少門牌。':'地址尚待補填。')+(!x.arrival||!x.departure?'網址未提供完整日期。':'')
 preview()
}
$('url').oninput=()=>{
 clearTimeout(delay);const v=++version
 const x=parseListing($('url').value.trim())
 for(const k of keys)$(k).value=''
 $('raw').value='';$('hint').textContent=x?'':'請貼上公開的 Booking.com 或 Airbnb 住宿頁網址。'
 if(x){
  $('hotel').value=x.title;$('arrival').value=x.arrival;$('departure').value=x.departure
  delay=setTimeout(()=>lookup(x,v),450)
 }
 preview()
}
$('raw').oninput=()=>{
 const data=extract($('raw').value)
 for(const k of keys)if(data[k])$(k).value=data[k].slice(0,k==='address'?350:200)
 preview()
}
$('address').oninput=$('hotel').oninput=preview
function clearForm(){
 version++;clearTimeout(delay);editing=null;$('form').reset();$('extra').open=false
 $('hint').textContent='';$('mode').textContent='新增住宿';$('submit').textContent='加入清單';$('cancel').textContent='清空';preview()
}
$('cancel').onclick=clearForm
$('form').onsubmit=e=>{
 e.preventDefault()
 const x=parseListing($('url').value.trim())
 if(!x)return alert('請貼上公開房源網址，勿使用訂單管理或搜尋頁。')
 const data=Object.fromEntries(keys.map(k=>[k,$(k).value.trim()]))
 if(data.arrival&&data.departure&&data.arrival>=data.departure)return alert('退房日期必須晚於入住日期')
 save(editing||'stay'+random(12),{...data,url:x.url})
 clearForm();render();$('list').scrollIntoView()
}
function render(){
 const records=[...cache.values()].filter(x=>x.id.startsWith('stay')&&x.data&&parseListing(x.data.url))
 records.sort((a,b)=>(a.data.arrival||'9999').localeCompare(b.data.arrival||'9999'))
 $('list').replaceChildren()
 for(const {id,data:d} of records){
  const x=parseListing(d.url),card=node('section','');card.className='stay'
  const nights=(Date.parse(d.departure)-Date.parse(d.arrival))/86400000
  const label=(d.arrival||'待定')+' → '+(d.departure||'待定')+(nights>0?' ｜ '+nights+' 晚':'')
  card.append(node('strong',label),node('h2',d.hotel),node('p',d.address||'地址待補'),link(x.platform,x.url),link(d.address?'Google Maps':'地圖搜尋名稱',maps(d.hotel,d.address)),node('br',''))
  const edit=node('button','修改'),del=node('button','刪除');del.className='alt'
  edit.onclick=()=>{
   clearForm();editing=id;$('url').value=x.url
   for(const k of keys)$(k).value=d[k]||''
   $('mode').textContent='修改住宿';$('submit').textContent='儲存修改';$('cancel').textContent='取消'
   preview();$('editor').scrollIntoView()
  }
  del.onclick=()=>{if(confirm('從三人的清單刪除「'+d.hotel+'」？')){save(id,null);if(editing===id)clearForm();render()}}
  card.append(edit,del);$('list').append(card)
 }
}
$('url').addEventListener('paste',event=>{
 const text=event.clipboardData.getData('text/plain').trim()
 const url=text.match(/https?:\/\/[^\s<>「」]+/)?.[0]
 if(!url||!parseListing(url))return
 const html=event.clipboardData.getData('text/html')
 const template=document.createElement('template')
 template.innerHTML=html
 const caption=template.content.querySelector('a')?.textContent?.trim()
 const extra=text.replace(url,'').trim()
 if(!extra&&!caption)return
 event.preventDefault()
 $('url').value=url;$('url').oninput()
 const data=extract(extra)
 if(!data.hotel&&caption&&!/https?:|^(?:Airbnb|Booking\.com)$/i.test(caption))data.hotel=caption.split(/\s+[-|·–]\s+/)[0]
 for(const k of keys)if(data[k]&&!$(k).value)$(k).value=data[k].slice(0,200)
 preview()
})
start()
