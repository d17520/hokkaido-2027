const ledger=location.pathname.endsWith('split.html')
$('ledger').hidden=!ledger;$('memo').hidden=ledger
document.title=$('heading').textContent=ledger?'旅行分帳':'旅伴備忘錄'
document.querySelectorAll('nav a')[ledger?2:1].setAttribute('aria-current','page')
const ids=[0,1,2], names=()=>ids.map(i=>value('name'+i,'旅伴 '+(i+1)))
function el(tag,text){let e=document.createElement(tag);e.textContent=text;return e}
let selected=0,editing=null
const fields=ids.map(i=>{
 const label=el('label','旅伴 '+(i+1)),input=el('input','')
 input.maxLength=16;input.required=true;label.append(input);$('names').firstElementChild.append(label)
 const tab=el('button','');tab.onclick=()=>{selected=i;render()};$('tabs').append(tab)
 $('payer').add(new Option('',i))
 const chip=el('label',''),check=el('input','');chip.className='chip';check.type='checkbox';check.checked=true
 chip.append(check,el('span',''));$('shares').append(chip)
 return input
})
$('names').onsubmit=e=>{
 e.preventDefault()
 const n=fields.map(f=>f.value.trim())
 if(n.includes('')||new Set(n).size<3)return alert('請輸入三個不同的名字')
 n.forEach((v,i)=>{if(v!==names()[i])save('name'+i,v)})
 $('settings').open=false;$('status').textContent='名字已更新';render()
}
const timers={}
$('note').maxLength=5000
$('note').oninput=()=>{
 const id='note'+selected
 clearTimeout(timers[id])
 const x={id,t:Math.max(Date.now(),(cache.get(id)?.t||0)+1),source:device,data:$('note').value,pending:true}
 keep(id,x);$('saved').textContent='已自動儲存於本機'
 timers[id]=setTimeout(()=>publish(x),750)
}
const checks=[...$('shares').querySelectorAll('input')]
function reset(){
 editing=null;$('mode').textContent='新增支出';$('submitBill').textContent='記一筆';$('cancel').hidden=true
 $('item').value='';$('amount').value='';checks.forEach(c=>c.checked=true)
}
$('cancel').onclick=reset
$('expense').onsubmit=e=>{
 e.preventDefault()
 const shares=ids.filter(i=>checks[i].checked)
 if(!shares.length)return alert('請勾選至少一人')
 save(editing||'bill'+random(12),{item:$('item').value.trim(),amount:+$('amount').value,currency:$('currency').value,payer:+$('payer').value,shares})
 reset();render()
}
function settle(bills){
 const paid=[0,0,0],owed=[0,0,0],transfers=[]
 for(const {payer,amount,shares} of bills){
  paid[payer]+=amount
  shares.forEach((i,k)=>owed[i]+=Math.floor(amount/shares.length)+(k<amount%shares.length?1:0))
 }
 const net=paid.map((p,i)=>p-owed[i])
 for(const i of ids)for(const j of ids){
  const n=Math.min(-net[i],net[j])
  if(n>0){transfers.push([i,j,n]);net[i]+=n;net[j]-=n}
 }
 return {paid,owed,transfers}
}
function render(changed=''){
 const n=names()
 ids.forEach(i=>{
  if(!$('settings').open||changed==='name'+i)fields[i].value=n[i]
  const tab=$('tabs').children[i];tab.textContent=n[i];tab.setAttribute('aria-pressed',i===selected)
  $('payer').options[i].textContent=n[i];checks[i].nextSibling.textContent=n[i]
 })
 $('owner').textContent=n[selected]+' 的備忘錄'
 if(!changed||changed==='note'+selected){
  $('note').value=value('note'+selected,'')
  $('saved').textContent=changed?'已收到同步內容':'輸入後自動儲存'
 }
 if(!ledger)return
 const bills=[...cache.values()].filter(x=>x.id.startsWith('bill')&&x.data).sort((a,b)=>b.t-a.t)
 $('count').textContent='支出明細 · '+bills.length+' 筆'
 $('result').textContent=bills.length?'':'記下第一筆支出後，這裡會顯示還款金額。'
 $('historyList').replaceChildren()
 const fmt=v=>v.toLocaleString('zh-TW')
 for(const cur of ['JPY','TWD']){
  const list=bills.map(x=>x.data).filter(x=>x.currency===cur)
  if(!list.length)continue
  const {paid,owed,transfers}=settle(list),r=$('result')
  r.append(el('h3',cur+' · 總支出 '+fmt(paid.reduce((a,b)=>a+b))))
  for(const i of ids)r.append(el('div',n[i]+'　已付 '+fmt(paid[i])+' ／ 應攤 '+fmt(owed[i])))
  for(const [i,j,v] of transfers)r.append(el('p',n[i]+' → '+n[j]+'　'+cur+' '+fmt(v)))
  if(!transfers.length)r.append(el('p','已結清'))
 }
 for(const {id,data:b} of bills){
  const row=el('div',''),edit=el('button','修改'),del=el('button','刪除')
  row.className='entry';edit.className=del.className='alt'
  row.append(el('strong',b.item+' · '+b.currency+' '+fmt(b.amount)),el('div',n[b.payer]+' 付款 ／ '+b.shares.map(i=>n[i]).join('、')+' 分攤'),edit,del)
  edit.onclick=()=>{
   editing=id;$('item').value=b.item;$('amount').value=b.amount;$('currency').value=b.currency;$('payer').value=b.payer
   checks.forEach((c,i)=>c.checked=b.shares.includes(i));$('cancel').hidden=false
   $('mode').textContent='修改支出';$('submitBill').textContent='儲存修改';$('mode').scrollIntoView()
  }
  del.onclick=()=>{if(confirm('從三人的帳本刪除「'+b.item+'」？')){save(id,null);if(editing===id)reset();render()}}
  $('historyList').append(row)
 }
}
start()

