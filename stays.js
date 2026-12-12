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
function verified(x){
 if(!x||x.country!=='jp')return ''
 const slug=new URL(x.url).pathname.split('/').pop().split('.')[0]
 return new Map([
 ['grand-toya','北海道虻田郡洞爺湖町洞爺湖温泉144'],
 ['sparkle','北海道札幌市中央区南6条西26丁目4-10 サンコート円山ガーデンヒルズ'],
 ['fukuihotel','北海道帯広市西1条南11-19'],
 ['dormy-inn-obihiro','北海道帯広市西2条南9-11-1']
 ]).get(slug)||''
}
function linkedPrice(url){
 const q=new URL(url).searchParams
 const unit=(q.get('price_currency')||q.get('currency')||q.get('selected_currency')||'').toUpperCase()
 if(!['TWD','JPY'].includes(unit))return
 const total=q.get('total_price'),night=q.get('nightly_price')||q.get('price_per_night')
 if(!/^\d{1,9}$/.test(total||night||''))return
 return (total?'總價 ':'每晚 ')+unit+' '+(total||night)
}
function rateUrl(x,arrival,departure){
 const u=new URL(x.url)
 if(!x.short){
  const b=x.platform==='Booking.com'
  u.searchParams.set(b?'group_adults':'adults',3)
  if(b){u.searchParams.set('no_rooms',1);u.searchParams.set('group_children',0)}
  if(arrival&&departure&&arrival<departure){
   u.searchParams.set(b?'checkin':'check_in',arrival)
   u.searchParams.set(b?'checkout':'check_out',departure)
  }
 }
 return u.href
}
function priceFrom(text){
 const choices=[]
 for(const l of text.normalize('NFKC').split(/\n/)){
  const line=l.trim()
  if(!line||/原價|折扣金額|清潔費|每人|per person|discount/i.test(line))continue
  const total=/總價|合計|總金額|總額|總計|總房價|共計|總費用|總共|total|全程|\d+\s*晚的價格/i.test(line)
  const night=/每晚|每夜|per night|\/\s*晚|\/night|一晚|×\s*\d+\s*晚/i.test(line)
  const matches=[...line.matchAll(/(NT\$|TWD|新台幣|新臺幣|JPY|日圓|日幣|日元|¥)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(JPY|TWD|日圓|日幣|日元|円|新台幣|新臺幣)/gi)]
  if(matches.length!==1||!total&&!night||total&&night)continue
  const m=matches[0],price=Number((m[2]||m[3]).replaceAll(',',''))
  if(price>0&&price<=999999999&&Number.isInteger(price))choices.push({price,unit:/NT|TWD|新/i.test(m[1]||m[4])?'TWD':'JPY',basis:total?'total':'night'})
 }
 const totals=choices.filter(c=>c.basis==='total')
 const best=totals.length?totals:choices
 return best.length===1?best[0]:null
}
function costText(d){
 if(!d.price)return '尚未記錄房價'
 const nights=(Date.parse(d.departure)-Date.parse(d.arrival))/86400000
 const total=d.basis==='night'?(nights>0?d.price*nights:0):d.price
 const fmt=n=>d.unit+' '+n.toLocaleString('zh-TW',{maximumFractionDigits:2})
 return (d.basis==='night'?'每晚 '+fmt(d.price)+' · ':'')+(total?'總價 '+fmt(total)+' · 3 人均分每人約 '+fmt(total/3):'請補齊日期')
}
function quote(){return {price:Number($('price').value)||0,unit:$('unit').value,basis:$('basis').value}}
function applyPrice(text){
 const rate=priceFrom(text)
 if(rate)for(const k of ['price','unit','basis'])$(k).value=rate[k]
 $('priceHint').textContent=rate?'已帶入報價，請核對日期、人數和稅費。':'未找到單一明確報價，請貼上「總價 NT$ 12,000」或「每晚 JPY 9,000」等文字，或手動輸入。'
}
function ratePreview(){
 const x=parseListing($('url').value.trim()),a=$('arrival').value,b=$('departure').value
 $('summaryRate').textContent=costText({...quote(),arrival:a,departure:b})
 if(x)$('preview').append(link(x.short?'開啟房源':a&&b&&a<b?'查價 · 3 位成人':'選日期查價',rateUrl(x,a,b)))
}

const keys=['hotel','address','arrival','departure']
let editing=null,version=0,delay
function preview(){
 const url=maps($('hotel').value.trim(),$('address').value.trim())
 $('preview').replaceChildren()
 ratePreview();if(url)$('preview').append(link($('address').value?'Google Maps 核對地址':'Google Maps 搜尋名稱',url))
}
async function lookup(x,v){
 if(verified(x)){
  if(!$('address').value)$('address').value=verified(x)
  $('hint').textContent='已帶入核對過的地址。'
  preview();return
 }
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
    if(p.street||p.locality||p.district)address=[p.postcode,p.state,p.city,p.district,p.locality,p.street,p.housenumber].filter(Boolean).join(' ')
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
 $('price').value='';$('quoteText').value='';$('priceHint').textContent=''
 $('raw').value='';$('hint').textContent=x?'':'請貼上公開的 Booking.com 或 Airbnb 住宿頁網址。'
 if(x){
  $('hotel').value=x.title;$('address').value=verified(x);$('arrival').value=x.arrival;$('departure').value=x.departure
  const priceText=linkedPrice($('url').value);if(priceText)applyPrice(priceText)
  delay=setTimeout(()=>lookup(x,v),450)
 }
 preview()
}
$('raw').oninput=()=>{
 const data=extract($('raw').value);applyPrice($('raw').value)
 for(const k of keys)if(data[k])$(k).value=data[k].slice(0,k==='address'?350:200)
 preview()
}
$('address').oninput=$('hotel').oninput=preview
function clearForm(){
 version++;clearTimeout(delay);editing=null;$('priceHint').textContent='';$('form').reset();$('extra').open=false
 $('hint').textContent='';$('mode').textContent='新增住宿';$('submit').textContent='加入清單';$('cancel').textContent='清空';preview()
}
$('cancel').onclick=clearForm
for(const k of ['price','unit','basis','arrival','departure'])$(k).oninput=preview
$('quoteText').oninput=()=>{applyPrice($('quoteText').value);preview()}
$('form').onsubmit=e=>{
 e.preventDefault()
 const x=parseListing($('url').value.trim())
 if(!x)return alert('請貼上公開房源網址，勿使用訂單管理或搜尋頁。')
 const data=Object.fromEntries(keys.map(k=>[k,$(k).value.trim()]))
 if(data.arrival&&data.departure&&data.arrival>=data.departure)return alert('退房日期必須晚於入住日期')
 save(editing||'stay'+random(12),{...data,url:x.url,...quote()})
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
  const address=d.address||verified(x)
  card.append(node('strong',label),node('h2',d.hotel),node('p',address||'地址待補'),node('p',costText(d)),link(x.platform+' 查價',rateUrl(x,d.arrival,d.departure)),link(address?'Google Maps':'地圖搜尋名稱',maps(d.hotel,address)),node('br',''))
  const edit=node('button','修改'),del=node('button','刪除');del.className='alt'
  edit.onclick=()=>{
   clearForm();editing=id;$('url').value=x.url
   for(const k of keys)$(k).value=d[k]||''
   $('address').value=address;$('price').value=d.price||'';$('unit').value=d.unit||'JPY';$('basis').value=d.basis||'total'
   if(!address)lookup(x,version)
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
 const data=extract(extra);if(extra||caption)applyPrice(extra||caption)
 if(!data.hotel&&caption&&!/https?:|^(?:Airbnb|Booking\.com)$/i.test(caption))data.hotel=caption.split(/\s+[-|·–]\s+/)[0]
 for(const k of keys)if(data[k]&&!$(k).value)$(k).value=data[k].slice(0,200)
 preview()
})
start()
