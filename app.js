(() => {
'use strict';
const CFG = window.SALARY_CONFIG || {};
const PAY=[['base','基本給'],['overtime','残業手当'],['allowance','各種手当'],['commute','通勤手当'],['other_pay','その他支給']];
const DED=[['health','健康保険'],['care','介護保険'],['pension','厚生年金'],['employment','雇用保険'],['income_tax','所得税'],['resident_tax','住民税'],['other_ded','その他控除']];
const BEN=[['housing_benefit','社宅の会社負担額']];  /* 明細の外で会社が負担している分：実質手取りに足す */
const KEYS=[...PAY,...DED,...BEN].map(a=>a[0]);
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen=n=>'¥'+Math.round(n).toLocaleString('ja-JP');
const man=n=>(n/10000).toLocaleString('ja-JP',{maximumFractionDigits:1})+'万';
const num=v=>{const n=Number(String(v??'').replace(/[,¥\s円]/g,''));return isFinite(n)?n:0};
const hasH=v=>v!==null&&v!==undefined&&v!=='';
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')};
const mLabel=m=>{const [y,mo]=m.split('-');return y+'年'+Number(mo)+'月'};
const calc=r=>{const pay=PAY.reduce((s,[k])=>s+num(r[k]),0),ded=DED.reduce((s,[k])=>s+num(r[k]),0),ben=BEN.reduce((s,[k])=>s+num(r[k]),0);return{pay,ded,net:pay-ded,ben,real:pay-ded+ben}};
const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m));
const hfmt=h=>(Math.round(h*10)/10).toLocaleString('ja-JP')+'時間';
const compOf=r=>String(r.company||'').trim();
const keyOf=r=>r.month+'_'+r.kind+'_'+compOf(r);

/* ---------- sample data (shown only while empty) ---------- */
const sample=(()=>{const out=[];const ot=[42000,38000,25000,51000,33000,28000,46000,30000,22000,39000,44000,36000];
  for(let i=0;i<12;i++){const d=new Date(2025,11+i,1);const m=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    const base=i>=4?312000:300000,pay=base+ot[i]+15000+12000;
    out.push({id:m+'_salary',month:m,kind:'salary',company:'サンプル株式会社',ot_hours:Math.round(ot[i]/2350*2)/2,base,overtime:ot[i],allowance:15000,commute:12000,other_pay:0,health:Math.round(pay*.05),care:0,pension:Math.round(pay*.0915),employment:Math.round(pay*.0055),income_tax:Math.round(pay*.026),resident_tax:i>=6?19800:18500,other_ded:0,memo:i===4?'昇給':''});}
  [['2025-12',620000],['2026-06',650000]].forEach(([m,b])=>out.push({id:m+'_bonus',month:m,kind:'bonus',company:'サンプル株式会社',ot_hours:null,base:b,overtime:0,allowance:0,commute:0,other_pay:0,health:Math.round(b*.05),care:0,pension:Math.round(b*.0915),employment:Math.round(b*.0055),income_tax:Math.round(b*.08),resident_tax:0,other_ded:0,memo:'賞与'}));
  return out})();

/* mode: loading | local | auth | cloud */
let histN=12,histKey='',rows=[],mode='loading',range='12',rFrom=null,rTo=null,AX=[],sel=null,editId=null,delArm=null,sb=null,user=null,compF='';
const allRows=()=>rows.length?rows:(mode==='local'||mode==='cloud'?sample:[]);
const view=()=>{const a=allRows();return compF?a.filter(r=>compOf(r)===compF):a};
/* companies, most recently paid first */
const companies=()=>{const last={};allRows().forEach(r=>{const c=compOf(r);if(c&&(!last[c]||r.month>last[c]))last[c]=r.month});return Object.keys(last).sort((a,b)=>last[a]<last[b]?1:-1)};
const isSample=()=>!rows.length&&(mode==='local'||mode==='cloud');
const setStatus=t=>{$('status').textContent=t};

/* ---------- storage ---------- */
const LS='salary-notebook-v1';
const loadLocal=()=>{try{const a=JSON.parse(localStorage.getItem(LS)||'[]');return Array.isArray(a)?a:[]}catch(e){return[]}};
const saveLocal=list=>{try{localStorage.setItem(LS,JSON.stringify(list))}catch(e){throw new Error('このブラウザに保存できませんでした')}};
const clean=r=>{const o={month:r.month,kind:r.kind==='bonus'?'bonus':'salary',company:compOf(r).slice(0,60),ot_hours:hasH(r.ot_hours)?Math.max(0,num(r.ot_hours)):null,memo:String(r.memo||'').slice(0,120)};KEYS.forEach(k=>o[k]=Math.round(num(r[k])));return o};

const store={
  async list(){
    if(mode==='cloud'){const {data,error}=await sb.from('payslips').select('*').order('month');if(error)throw error;return data||[]}
    return loadLocal();
  },
  async save(r,oldId){
    const body=clean(r);
    if(mode==='cloud'){
      const old=oldId&&rows.find(x=>x.id===oldId);
      if(old&&keyOf(old)!==keyOf(body)){const {error}=await sb.from('payslips').delete().eq('id',oldId);if(error)throw error}
      const {error}=await sb.from('payslips').upsert({...body,user_id:user.id},{onConflict:'user_id,month,kind,company'});if(error)throw error;return;
    }
    const list=loadLocal().filter(x=>x.id!==oldId&&x.id!==keyOf(body));list.push({id:keyOf(body),...body,savedAt:new Date().toISOString()});saveLocal(list);
  },
  async saveMany(items){
    const bodies=items.map(clean);
    if(mode==='cloud'){
      const uniq=new Map();bodies.forEach(b=>uniq.set(keyOf(b),{...b,user_id:user.id}));
      const {error}=await sb.from('payslips').upsert([...uniq.values()],{onConflict:'user_id,month,kind,company'});if(error)throw error;return;
    }
    const map=new Map(loadLocal().map(x=>[x.id,x]));bodies.forEach(b=>map.set(keyOf(b),{id:keyOf(b),...b,savedAt:new Date().toISOString()}));saveLocal([...map.values()]);
  },
  async remove(id){
    if(mode==='cloud'){const {error}=await sb.from('payslips').delete().eq('id',id);if(error)throw error;return}
    saveLocal(loadLocal().filter(x=>x.id!==id));
  }
};
async function reload(){try{rows=await store.list()}catch(e){setStatus('読み込みに失敗しました：'+errText(e))}render()}
const errText=e=>{const m=String(e&&(e.message||e.code)||e||'エラー');
  if(/Invalid login credentials/i.test(m))return 'メールアドレスかパスワードが違います。';
  if(/Email not confirmed/i.test(m))return '確認メールのリンクを開いてからログインしてください。';
  if(/already registered/i.test(m))return 'このメールアドレスは登録済みです。ログインしてください。';
  if(/Password should be/i.test(m))return 'パスワードは6文字以上にしてください。';
  if(/housing_benefit/i.test(m))return 'データベースに社宅の会社負担額の列がありません。supabase/migrations/003_housing_benefit.sql を実行してください。';
  if(/company/i.test(m)&&/column|schema cache|constraint|conflict/i.test(m))return 'データベースに企業名の列がありません。supabase/migrations/002_company.sql を実行してください。';
  if(/relation .*payslips|payslips.*does not exist|schema cache/i.test(m))return 'データベースの表がありません。supabase/schema.sql を実行してください。';
  if(/Failed to fetch|NetworkError/i.test(m))return '通信できませんでした。電波の状況を確認してください。';
  return m};

/* ---------- form ---------- */
const field=([k,l])=>`<label for="f-${k}">${l}<input class="yen" id="f-${k}" inputmode="numeric" placeholder="0"></label>`;
$('payF').innerHTML=PAY.map(field).join('');$('dedF').innerHTML=DED.map(field).join('');if(!$('f-housing_benefit'))$('benF').innerHTML=BEN.map(field).join('');
const readForm=()=>{const r={month:$('f-month').value,kind:$('f-kind').value,company:$('f-company').value.trim().slice(0,60),memo:$('f-memo').value.trim().slice(0,120)};KEYS.forEach(k=>r[k]=num($('f-'+k).value));if(r.kind==='bonus')BEN.forEach(([k])=>r[k]=0);const h=$('f-ot_hours').value.trim();r.ot_hours=h===''?null:Math.max(0,num(h));return r};
const live=()=>{const c=calc(readForm());$('sPay').textContent=yen(c.pay);$('sDed').textContent=yen(c.ded);$('sNet').textContent=yen(c.net);$('sReal').textContent=yen(c.real);$('sRealBox').hidden=!c.ben};
$('form').addEventListener('input',live);
const kindUI=()=>{$('benSet').hidden=$('f-kind').value==='bonus';live()};
$('f-kind').addEventListener('change',kindUI);
['f-company','f-housing_benefit'].forEach(id=>$(id).addEventListener('input',e=>{e.target.dataset.touched='1'}));
document.querySelectorAll('input.yen').forEach(i=>i.addEventListener('blur',()=>{const n=num(i.value);i.value=n?n.toLocaleString('ja-JP'):''}));
const clearForm=()=>{editId=null;$('form').reset();delete $('f-company').dataset.touched;delete $('f-housing_benefit').dataset.touched;$('f-month').value=today();$('f-company').value=compF||(rows.length?companies()[0]||'':'');$('formTitle').textContent='給与明細を入力';$('saveBtn').textContent='保存する';delete $('saveBtn').dataset.ok;kindUI();markEditing()};
function markEditing(){document.querySelectorAll('#hist tr.hrow').forEach(tr=>tr.classList.toggle('editing',editId!=null&&tr.dataset.id===String(editId)))}
const fillForm=r=>{editId=r.id;$('f-month').value=r.month;$('f-kind').value=r.kind;$('f-company').value=compOf(r);$('f-memo').value=r.memo||'';$('f-ot_hours').value=hasH(r.ot_hours)?num(r.ot_hours):'';KEYS.forEach(k=>{const n=num(r[k]);$('f-'+k).value=n?n.toLocaleString('ja-JP'):''});$('formTitle').textContent=mLabel(r.month)+(r.kind==='bonus'?'の賞与':'の給与')+'を編集';$('saveBtn').textContent='更新する';kindUI();markEditing();$('form').scrollIntoView({behavior:'smooth',block:'start'})};
$('resetBtn').onclick=()=>{clearForm();$('msg').textContent=''};
$('form').addEventListener('submit',async e=>{e.preventDefault();const r=readForm();
  if(!validMonth(r.month)){$('msg').textContent='支給年月を入れてください。';return}
  const c=calc(r);if(!c.pay){$('msg').textContent='支給額を1つ以上入れてください。';return}
  const dup=rows.find(x=>keyOf(x)===keyOf(r)&&x.id!==editId);
  if(dup&&$('saveBtn').dataset.ok!==keyOf(r)){$('saveBtn').dataset.ok=keyOf(r);$('msg').textContent=(compOf(r)?compOf(r)+'の':'')+mLabel(r.month)+'の'+(r.kind==='bonus'?'賞与':'給与')+'はもう登録済みです。もう一度押すと上書きします。';return}
  $('saveBtn').disabled=true;$('msg').textContent='保存しています…';
  try{await store.save(r,editId);sel=r.month;clearForm();$('msg').textContent=mLabel(r.month)+'を保存しました（手取り '+yen(c.net)+(c.ben?'、実質手取り '+yen(c.real):'')+'）。';await reload()}
  catch(err){$('msg').textContent='保存できませんでした：'+errText(err)}
  $('saveBtn').disabled=false});

/* ---------- aggregation ---------- */
function months(){const by={};view().forEach(r=>{if(!validMonth(r.month))return;const c=calc(r);const m=by[r.month]||(by[r.month]={m:r.month,pay:0,ded:0,net:0,ben:0,real:0,sal:0,spay:0,bon:0,hrs:null,otpay:0,items:[]});
  m.pay+=c.pay;m.ded+=c.ded;m.net+=c.net;m.ben+=c.ben;m.real+=c.real;m.items.push(r);
  if(r.kind==='bonus')m.bon+=c.net;else{m.sal+=c.net;m.spay+=c.pay;m.otpay+=num(r.overtime);if(hasH(r.ot_hours))m.hrs=(m.hrs||0)+num(r.ot_hours)}});
  return Object.values(by).sort((a,b)=>a.m<b.m?-1:1)}
/* ---------- 期間スライサー ----------
   range: '12'（直近12か月）| 'all' | '2025'（年度：2025年4月〜2026年3月）| 'custom'（つまみで動かした）
   rFrom〜rTo: 表示する月の範囲（両端を含む）。AX: 最初の明細から最後の明細までの連続した月 */
const addM=(m,k)=>{const [y,mo]=m.split('-').map(Number);const t=y*12+mo-1+k;return Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')};
const axisOf=ms=>{const out=[];if(!ms.length)return out;let m=ms[0].m;const last=ms[ms.length-1].m;while(m<=last&&out.length<1200){out.push(m);m=addM(m,1)}return out};
const clampM=(m,f,l)=>m<f?f:m>l?l:m;
function applyRange(){
  if(!AX.length){rFrom=rTo=null;return}
  const f=AX[0],l=AX[AX.length-1];
  if(range==='all'){rFrom=f;rTo=l}
  else if(range==='12'){rTo=l;rFrom=clampM(addM(l,-11),f,l)}
  else if(/^\d{4}$/.test(range)){const y=Number(range);rFrom=clampM(y+'-04',f,l);rTo=clampM((y+1)+'-03',f,l)}
  else{rFrom=clampM(rFrom||f,f,l);rTo=clampM(rTo||l,f,l);if(rFrom>rTo)[rFrom,rTo]=[rTo,rFrom]}
}
const inRange=ms=>rFrom?ms.filter(x=>x.m>=rFrom&&x.m<=rTo):ms;
const presetOf=()=>{if(!AX.length)return '12';const f=AX[0],l=AX[AX.length-1];
  if(rFrom===f&&rTo===l)return 'all';
  if(rTo===l&&rFrom===clampM(addM(l,-11),f,l))return '12';
  const y=fyOf(rFrom);if(fyOf(rTo)===y&&rFrom===clampM(y+'-04',f,l)&&rTo===clampM((y+1)+'-03',f,l))return String(y);
  return 'custom'};
function slicer(ms){
  const box=$('slicer'),n=AX.length;box.hidden=n<2;if(n<2)return;
  const a=$('sFrom'),b=$('sTo'),i0=AX.indexOf(rFrom),i1=AX.indexOf(rTo);
  a.max=b.max=String(n-1);if(document.activeElement!==a)a.value=String(i0);if(document.activeElement!==b)b.value=String(i1);
  a.style.zIndex=i0===n-1?'3':'';  a.setAttribute('aria-valuetext',mLabel(rFrom));b.setAttribute('aria-valuetext',mLabel(rTo));
  const cnt=i1-i0+1;$('sLabel').textContent=`${mLabel(rFrom)} 〜 ${mLabel(rTo)}（${cnt}か月）`;
  const pct=i=>n>1?i/(n-1)*100:0;
  $('sSel').style.left=pct(i0)+'%';$('sSel').style.width=(pct(i1)-pct(i0))+'%';
  /* つまみの下に各月の実質手取りを小さな棒で描く（Excelのタイムラインのように） */
  const by={};ms.forEach(x=>by[x.m]=x.real);const mx=Math.max(1,...ms.map(x=>x.real));
  const bw=Math.max(1,Math.min(10,100/n*.6));
  $('sBars').innerHTML=AX.map((m,i)=>by[m]?`<i style="left:${pct(i)}%;width:${bw}%;height:${Math.max(6,by[m]/mx*100)}%" class="${m>=rFrom&&m<=rTo?'on':''}"></i>`:'').join('');
  const every=n>48?24:n>24?12:n>12?6:n>6?3:1;
  $('sTicks').innerHTML=AX.map((m,i)=>{const mo=Number(m.slice(5));const p=pct(i),show=p>12&&p<88&&(every>=12?mo===1:(mo-1)%every===0);return show?`<span style="left:${pct(i)}%">${mo===1?esc(m.slice(0,4))+'年':mo+'月'}</span>`:''}).join('')+`<span class="e0">${esc(mLabel(AX[0]))}</span><span class="e1">${esc(mLabel(AX[n-1]))}</span>`;
}
function onSlide(e){
  let a=Number($('sFrom').value),b=Number($('sTo').value);
  /* つまみが交差したら、動かしている方をもう一方の位置で止める */
  if(a>b){if(e.target.id==='sFrom'){a=b;$('sFrom').value=String(b)}else{b=a;$('sTo').value=String(a)}}
  rFrom=AX[a];rTo=AX[b];range=presetOf();render();
}
['sFrom','sTo'].forEach(id=>$(id).addEventListener('input',onSlide));

/* ---------- render ---------- */
function render(){
  const ms=months();AX=axisOf(ms);
  const yrs=[...new Set(ms.map(x=>String(fyOf(x.m))))].reverse();  /* 年度 */
  if(/^\d{4}$/.test(range)&&!yrs.includes(range))range='12';
  applyRange();
  const vis=inRange(ms);
  $('banner').hidden=!isSample();
  if(!sel||!vis.find(x=>x.m===sel))sel=vis.length?vis[vis.length-1].m:null;
  const cs=companies();if(compF&&!cs.includes(compF))compF='';
  $('compWrap').hidden=cs.length<2&&!compF;
  $('compSel').innerHTML='<option value="">すべての企業</option>'+cs.map(c=>`<option value="${esc(c)}"${c===compF?' selected':''}>${esc(c)}</option>`).join('');
  $('companyList').innerHTML=cs.map(c=>`<option value="${esc(c)}"></option>`).join('');
  const fc=$('f-company');if(!editId&&!fc.value&&!fc.dataset.touched&&rows.length)fc.value=compF||cs[0]||'';
  /* 社宅の会社負担額は毎月ほぼ同じなので、同じ企業の直近の給与から引き継ぐ */
  const fb=$('f-housing_benefit');if(!editId&&!fb.value&&!fb.dataset.touched&&rows.length){const prev=rows.filter(r=>r.kind!=='bonus'&&compOf(r)===fc.value.trim()).sort((a,b)=>a.month<b.month?1:-1)[0];const v=prev?num(prev.housing_benefit):0;if(v){fb.value=v.toLocaleString('ja-JP');live()}}
  $('range').innerHTML=[['12','直近12か月'],['all','全期間'],...yrs.map(y=>[y,y+'年度'])].map(([v,l])=>`<button type="button" data-r="${esc(v)}" aria-pressed="${v===range}">${esc(l)}</button>`).join('');
  slicer(ms);
  /* 社宅の会社負担があれば「実質手取り」＝手取り＋会社負担で数える */
  const hasBen=ms.some(x=>x.ben>0),NL=hasBen?'実質手取り':'手取り',sr=x=>x.sal+x.ben;
  $('legBen').hidden=!vis.some(x=>x.ben>0);
  $('figNote').textContent=hasBen?'棒の高さ＝総支給額＋社宅の会社負担額。棒をタップすると右に内訳が出ます。':'棒の高さ＝総支給額。棒をタップすると右に内訳が出ます。';
  $('yrReal').hidden=!hasBen;
  /* 上部のサマリはスライサーで選んだ期間（vis）で集計する */
  const nMon=rFrom?AX.indexOf(rTo)-AX.indexOf(rFrom)+1:0;
  const per=rFrom?(rFrom===rTo?mLabel(rFrom):`${mLabel(rFrom)}〜${mLabel(rTo)}`):'';
  const sal=vis.filter(x=>x.sal>0),latest=sal.slice(-2);
  const payP=vis.reduce((s,x)=>s+x.pay,0),netP=vis.reduce((s,x)=>s+x.real,0),dedP=vis.reduce((s,x)=>s+x.ded,0),benP=vis.reduce((s,x)=>s+x.ben,0);
  /* 実質手取りの月平均（賞与込み）＝期間の実質手取り合計 ÷ 明細のある月数 */
  const avg=vis.length?netP/vis.length:0;
  /* 実質総支給の月平均（賞与込み）＝期間の実質総支給 ÷ 明細のある月数 */
  const avgG=vis.length?vis.reduce((s,x)=>s+x.pay+x.ben,0)/vis.length:0,GL=hasBen?'実質総支給':'総支給';
  if(!ms.length){$('lead').textContent=mode==='auth'?'ログインすると、あなたの明細が表示されます。':mode==='loading'?'読み込み中…':'まだ明細がありません。下のフォームから最初の1か月分を入れてください。';$('kpis').innerHTML=''}
  else if(!vis.length){$('lead').textContent=(compF?compF+'の':'')+per+'の明細はありません。スライサーで期間を広げてください。';$('kpis').innerHTML=''}
  else{
    const adj=latest.length===2&&addM(latest[0].m,1)===latest[1].m;
    const diff=f=>{if(latest.length!==2)return '';const d=f(latest[1])-f(latest[0]);return `<i class="${d>=0?'up':'dn'}">${adj?'前月比':'前回比'} ${d>=0?'+':'−'}${yen(Math.abs(d)).slice(1)}円</i>`};
    /* 手取り（会社負担を除く）：明細どおりの手取り */
    const netPl=vis.reduce((s,x)=>s+x.net,0),avgPl=vis.length?netPl/vis.length:0;
    $('lead').textContent=(compF?compF+'の':'')+`${per}（${nMon}か月）の`+(benP
      ?`実質総支給は ${man(payP+benP)}円、実質手取りは合計 ${man(netP)}円（手取り ${man(netPl)}円＋社宅の会社負担 ${man(benP)}円）、月平均は ${man(avg)}円（賞与込み）です。`
      :`手取りは合計 ${man(netP)}円、月平均は ${man(avg)}円（賞与込み）です。`)+`総支給のうち ${payP?Math.round(dedP/payP*100):0}% が税と社会保険で引かれています。`;
    const lt=latest[latest.length-1],ml=lt?esc(mLabel(lt.m)):'最新月';
    /* 1段目：支給　2段目：手取り（会社負担を除く）　3段目：実質手取り。会社負担がなければ2段目と3段目は同じなので1段にまとめる */
    const R=[
      [[yen(payP),`期間の総支給（${nMon}か月）`,''],...(hasBen?[[yen(payP+benP),'期間の実質総支給','']]:[]),[yen(avgG),GL+' 月平均（賞与込み）','']],
      ...(hasBen?[[[lt?yen(lt.sal):'—',ml+'の手取り',diff(x=>x.sal)],[yen(netPl),'期間の手取り合計',''],[yen(avgPl),'手取り 月平均（賞与込み）','']]]:[]),
      [[lt?yen(sr(lt)):'—',ml+'の'+NL,diff(sr)],[yen(netP),'期間の'+NL+'合計',''],[yen(avg),NL+' 月平均（賞与込み）','']]];
    $('kpis').innerHTML=R.map(r=>[...r,...Array(3-r.length).fill(null)].map(k=>k?`<div class="kpi"><b class="num">${k[0]}</b><span>${k[1]}</span> ${k[2]}</div>`:'<div class="kpi blank"></div>').join('')).join('');
  }
  drawState.vis=vis;draw();draw2();otStats(vis);detail(ms.find(x=>x.m===sel));hist();years(ms);
}
const drawState={vis:[]};
const svg=$('chart'),fig=$('fig'),svg2=$('chart2'),fig2=$('fig2');
const setEmpty=(f,text)=>{let e=f.querySelector('.empty');if(text){if(!e){e=document.createElement('div');e.className='empty';f.appendChild(e)}e.textContent=text}else if(e)e.remove()};
const xTick=(x,i,cx,H)=>{const [yy,mm]=x.m.split('-');return `<text x="${cx}" y="${H-10}" text-anchor="middle">${Number(mm)===1||i===0?esc(yy.slice(2))+'/':''}${Number(mm)}</text>`};
function draw(){
  const vis=drawState.vis,W=svg.clientWidth,H=svg.clientHeight;if(!W||!H)return;
  if(!vis.length){svg.innerHTML='';setEmpty(fig,'保存した明細がここにグラフで並びます');return}
  setEmpty(fig,'');
  const L=W<520?40:62,R=8,T=26,B=30,iw=W-L-R,ih=H-T-B;
  const max=Math.max(...vis.map(x=>x.pay+x.ben),1);
  const step=[10000,20000,50000,100000,200000,250000,500000,1000000].find(s=>max/s<=5)||1000000;
  const top=Math.ceil(max/step)*step,y=v=>T+ih-v/top*ih;
  const bw=iw/vis.length,w=Math.max(3,Math.min(48,bw*.66));
  let g='<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--bg)"/><rect width="3" height="6" fill="var(--ink)"/></pattern></defs>';
  for(let v=0;v<=top;v+=step)g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)" stroke-width="${v?1:1.5}"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${W<520?(v/10000)+'万':(v/10000).toLocaleString('ja-JP')+'万円'}</text>`;
  const every=Math.ceil(vis.length/(W<520?6:12));
  /* 下から：給与の手取り（黒）→ 社宅の会社負担（斜線）→ 賞与の手取り（黄）→ 控除（グレー） */
  vis.forEach((x,i)=>{const cx=L+bw*i+bw/2,x0=cx-w/2,on=x.m===sel,ySal=y(x.sal),yBen=y(x.sal+x.ben),yBon=y(x.sal+x.ben+x.bon),yDed=y(x.pay+x.ben);
    g+=`<g class="hit" data-m="${esc(x.m)}"><rect x="${L+bw*i}" y="${T}" width="${bw}" height="${ih}" fill="${on?'var(--panel)':'transparent'}"/>`+
      `<rect x="${x0}" y="${ySal}" width="${w}" height="${Math.max(0,y(0)-ySal)}" fill="var(--ink)"/>`+
      (x.ben?`<rect x="${x0+.5}" y="${yBen+.5}" width="${w-1}" height="${Math.max(0,ySal-yBen-1)}" fill="url(#hatch)" stroke="var(--ink)"/>`:'')+
      (x.bon?`<rect x="${x0}" y="${yBon}" width="${w}" height="${Math.max(0,yBen-yBon)}" fill="var(--y)"/>`:'')+
      `<rect x="${x0}" y="${yDed}" width="${w}" height="${Math.max(0,yBon-yDed)}" fill="var(--con)"/></g>`;
    if(i%every===0||i===vis.length-1)g+=xTick(x,i,cx,H);
    if(on)g+=`<text x="${Math.min(W-R-4,Math.max(L+4,cx))}" y="${yDed-8}" text-anchor="${cx>W-60?'end':cx<L+60?'start':'middle'}" style="fill:var(--ink);font-weight:600;paint-order:stroke;stroke:var(--bg);stroke-width:4px">${man(x.pay+x.ben)}</text>`;
  });
  svg.innerHTML=g;
}
function draw2(){
  const vis=drawState.vis.filter(x=>x.sal>0),W=svg2.clientWidth,H=svg2.clientHeight;if(!W||!H)return;
  const has=vis.filter(x=>x.hrs!=null);
  if(!has.length){svg2.innerHTML='';setEmpty(fig2,'給与明細に残業時間を入れると、ここに推移が出ます');return}
  setEmpty(fig2,'');
  const L=W<520?34:52,R=W<520?8:96,T=18,B=30,iw=W-L-R,ih=H-T-B;
  const top=Math.max(50,Math.ceil(Math.max(...has.map(x=>x.hrs))/10)*10),y=v=>T+ih-v/top*ih;
  const bw=iw/vis.length,w=Math.max(3,Math.min(40,bw*.56));
  const avg=has.reduce((s,x)=>s+x.hrs,0)/has.length;
  let g='';
  for(let v=0;v<=top;v+=top>80?20:10)g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${v}${W<520?'':'h'}</text>`;
  const every=Math.ceil(vis.length/(W<520?6:12));
  vis.forEach((x,i)=>{const cx=L+bw*i+bw/2,on=x.m===sel;
    g+=`<g class="hit" data-m="${esc(x.m)}"><rect x="${L+bw*i}" y="${T}" width="${bw}" height="${ih}" fill="${on?'var(--panel)':'transparent'}"/>`;
    if(x.hrs!=null)g+=`<rect x="${cx-w/2}" y="${y(x.hrs)}" width="${w}" height="${Math.max(0,y(0)-y(x.hrs))}" fill="${x.hrs>45?'var(--neg)':'var(--ink)'}"/>`;
    g+='</g>';
    if(on&&x.hrs!=null)g+=`<text x="${cx}" y="${y(x.hrs)-7}" text-anchor="middle" style="fill:var(--ink);font-weight:600;paint-order:stroke;stroke:var(--bg);stroke-width:4px">${Math.round(x.hrs*10)/10}h</text>`;
    if(i%every===0||i===vis.length-1)g+=xTick(x,i,cx,H)});
  g+=`<line x1="${L}" x2="${W-R}" y1="${y(45)}" y2="${y(45)}" stroke="var(--neg)" stroke-width="1.5" stroke-dasharray="5 4"/><line x1="${L}" x2="${W-R}" y1="${y(avg)}" y2="${y(avg)}" stroke="var(--mute)" stroke-width="1.5"/>`;
  if(W>=520)g+=`<text x="${W-R+6}" y="${y(45)+4}" style="fill:var(--neg)">45h 上限</text><text x="${W-R+6}" y="${y(avg)+(Math.abs(y(avg)-y(45))<16?16:4)}">平均 ${Math.round(avg*10)/10}h</text>`;
  svg2.innerHTML=g;
}
const ro1=new ResizeObserver(draw);ro1.observe(svg);
const ro2=new ResizeObserver(draw2);ro2.observe(svg2);
[svg,svg2].forEach(s=>s.addEventListener('click',e=>{const h=e.target.closest('.hit');if(h){sel=h.dataset.m;render()}}));
function otStats(vis){
  const has=vis.filter(x=>x.sal>0&&x.hrs!=null);
  if(!has.length){$('otk').innerHTML='<div><span>残業時間がまだ入っていません</span></div>';$('otTitle').textContent='残業時間の推移';return}
  const last=has[has.length-1],avg=has.reduce((s,x)=>s+x.hrs,0)/has.length,mx=has.reduce((a,b)=>b.hrs>a.hrs?b:a);
  const tot=has.reduce((s,x)=>s+x.hrs,0),paid=has.filter(x=>x.hrs>0),totPay=paid.reduce((s,x)=>s+x.otpay,0),totH=paid.reduce((s,x)=>s+x.hrs,0),over=has.filter(x=>x.hrs>45).length;
  $('otTitle').textContent=`残業時間は月平均 ${hfmt(avg)}${over?`、45時間超えが${over}か月`:''}`;
  $('otk').innerHTML=[[hfmt(last.hrs),esc(mLabel(last.m))],[hfmt(avg),'表示期間の月平均'],[hfmt(mx.hrs),'最多（'+esc(mLabel(mx.m))+'）'],[hfmt(tot),'表示期間の合計'],[totH?yen(totPay/totH):'—','残業1時間あたりの手当'],[over+'か月','月45時間を超えた月']]
    .map(([b,s])=>`<div><b class="num">${b}</b><span>${s}</span></div>`).join('');
}
function detail(x){const d=$('det');
  if(!x){d.innerHTML='<h3>内訳</h3><p class="note">明細を保存すると、選んだ月の内訳がここに出ます。</p>';return}
  const sum={};x.items.forEach(r=>KEYS.forEach(k=>sum[k]=(sum[k]||0)+num(r[k])));
  const rowsH=list=>list.filter(([k])=>sum[k]).map(([k,l])=>`<tr><td>${l}</td><td class="num">${yen(sum[k])}</td></tr>`).join('');
  const memo=x.items.map(r=>r.memo).filter(Boolean).join('、');
  const cos=[...new Set(x.items.map(compOf).filter(Boolean))].join('・');
  d.innerHTML=`<h3>${esc(mLabel(x.m))}${x.bon?'<span class="tag">賞与あり</span>':''}</h3>${cos?`<div class="co">${esc(cos)}</div>`:''}
    <div class="net num">${yen(x.real)}</div><div class="note">${x.ben?`実質手取り（手取り ${yen(x.net)} ＋ 社宅の会社負担 ${yen(x.ben)}）<br>手取り＝総支給 ${yen(x.pay)} − 控除 ${yen(x.ded)}`:`手取り（総支給 ${yen(x.pay)} − 控除 ${yen(x.ded)}）`}${x.hrs!=null?'<br>残業 '+hfmt(x.hrs):''}</div>
    <table><tr class="h"><td>支給</td><td class="num">${yen(x.pay)}</td></tr>${rowsH(PAY)}<tr class="h"><td>控除</td><td class="num">${yen(x.ded)}</td></tr>${rowsH(DED)}${x.ben?`<tr class="h"><td>会社負担（明細外）</td><td class="num">${yen(x.ben)}</td></tr>${rowsH(BEN)}`:''}</table>
    ${memo?`<p class="note" style="margin:12px 0 0">メモ：${esc(memo)}</p>`:''}
    ${isSample()?'':`<div class="dedit">${x.items.map(r=>`<button type="button" class="sm" data-ed="${esc(r.id)}">${r.kind==='bonus'?'賞与':'給与'}${x.items.length>1&&compOf(r)?'（'+esc(compOf(r))+'）':''}を編集</button>`).join('')}</div>`}`;
}
function hist(){
  /* スライサーで選んだ期間の明細だけ。期間が変わったら12か月表示に戻す */
  const rk=rFrom+'_'+rTo+'_'+compF;if(rk!==histKey){histKey=rk;histN=12}
  const list=[...view()].filter(r=>validMonth(r.month)&&(!rFrom||(r.month>=rFrom&&r.month<=rTo))).sort((a,b)=>a.month<b.month?1:a.month>b.month?-1:a.kind<b.kind?1:-1);
  const per=rFrom?(rFrom===rTo?mLabel(rFrom):`${mLabel(rFrom)}〜${mLabel(rTo)}`):'';
  if(!list.length){$('histSub').textContent=per?per+'の明細を表示しています。':'';$('histMore').hidden=true;$('histLessBtn').hidden=true;$('hist').innerHTML=`<tr><td colspan="5" class="note">${rows.length&&rFrom?'この期間の明細はありません。':'まだ明細がありません。'}</td></tr>`;return}
  /* 新しい順に histN か月分だけ表示（同じ月の給与と賞与はまとめて1か月と数える） */
  const allM=[...new Set(list.map(r=>r.month))],shownM=new Set(allM.slice(0,histN)),shown=list.filter(r=>shownM.has(r.month)),rest=list.length-shown.length;
  const more=$('histMore');more.hidden=!rest;
  if(rest){const restM=allM.length-shownM.size;$('histMoreBtn').textContent=`さらに${Math.min(12,restM)}か月分を表示`;$('histAllBtn').hidden=restM<=12;$('histMoreNote').textContent=`ほかに${restM}か月分（${rest}件）あります`}
  $('histLessBtn').hidden=histN<=12;
  $('histSub').textContent=per+'の明細を表示しています'+(allM.length>shownM.size?`（新しい順に${shownM.size}か月分）`:'')+'。スライサーと連動します。'+(isSample()?'':'行を押すと編集できます。');
  const s=isSample();
  $('hist').innerHTML=shown.map(r=>{const c=calc(r);return`<tr${s?'':` class="hrow${String(editId)===String(r.id)?' editing':''}" data-id="${esc(r.id)}" tabindex="0" title="クリックで編集"`}><td><span class="num">${esc(mLabel(r.month))}</span>${r.kind==='bonus'?'<span class="tag">賞与</span>':''}${compOf(r)?`<div class="co">${esc(compOf(r))}</div>`:''}</td><td class="num">${yen(c.pay)}</td><td class="num">${yen(c.ded)}</td><td class="num"><b>${yen(c.net)}</b>${c.ben?`<div class="co">実質 ${yen(c.real)}</div>`:''}</td><td class="ops">${s?'<span class="note">サンプル</span>':`<span class="edhint" aria-hidden="true">編集</span> <button type="button" class="sm" data-del="${esc(r.id)}">${delArm===r.id?'本当に削除':'削除'}</button>`}</td></tr>`}).join('');
}
$('histMoreBtn').onclick=()=>{histN+=12;hist()};
$('histAllBtn').onclick=()=>{histN=Infinity;hist()};
$('histLessBtn').onclick=()=>{histN=12;hist();$('hist').closest('.tbl').scrollIntoView({behavior:'smooth',block:'start'})};
const editById=id=>{const r=rows.find(x=>String(x.id)===String(id));if(r)fillForm(r)};
$('hist').addEventListener('keydown',e=>{const tr=e.target.closest&&e.target.closest('tr.hrow');if(tr&&e.target===tr&&(e.key==='Enter'||e.key===' ')){e.preventDefault();editById(tr.dataset.id)}});
$('det').addEventListener('click',e=>{const b=e.target.closest('button[data-ed]');if(b)editById(b.dataset.ed)});
$('hist').addEventListener('click',async e=>{const b=e.target.closest('button');
  if(!b){const tr=e.target.closest('tr.hrow');if(tr)editById(tr.dataset.id);return}
  if(b.dataset.del){const id=b.dataset.del;if(delArm!==id){delArm=id;hist();return}delArm=null;b.disabled=true;
    try{await store.remove(id);$('msg').textContent='削除しました。';if(editId===id)clearForm();await reload()}catch(err){$('msg').textContent='削除できませんでした：'+errText(err);hist()}}});
/* 年度（4月始まり・翌年3月終わり）で集計。2025年4月〜2026年3月 → 2025年度 */
const fyOf=m=>{const y=Number(m.slice(0,4)),mo=Number(m.slice(5));return mo>=4?y:y-1};
function years(ms){const by={};ms.forEach(x=>{const y=fyOf(x.m);const o=by[y]||(by[y]={pay:0,ded:0,net:0,real:0,bon:0,n:0});o.pay+=x.pay;o.ded+=x.ded;o.net+=x.net;o.real+=x.real;o.bon+=x.bon;o.n++});
  const ys=Object.keys(by).map(Number).sort((a,b)=>b-a),hb=ms.some(x=>x.ben>0);
  $('years').innerHTML=ys.length?ys.map(y=>{const o=by[y],on=rFrom===clampM(y+'-04',AX[0],AX[AX.length-1])&&rTo===clampM((y+1)+'-03',AX[0],AX[AX.length-1]);
    return`<tr class="fy${on?' on':''}" data-fy="${y}" tabindex="0" title="クリックでこの年度をグラフに表示"><td class="num">${y}年度<div class="co">${y}年4月〜${y+1}年3月${o.n<12?`（${o.n}か月分）`:''}</div></td><td class="num">${yen(o.pay)}</td><td class="num">${yen(o.ded)}</td><td class="num">${hb?yen(o.net):`<b>${yen(o.net)}</b>`}</td>${hb?`<td class="num"><b>${yen(o.real)}</b></td>`:''}<td class="num">${yen(o.bon)}</td></tr>`}).join(''):'<tr><td colspan="6" class="note">—</td></tr>'}
/* 年度の行を押すと、スライサーをその年度に合わせる */
const pickFy=tr=>{if(!tr||!AX.length)return;const y=Number(tr.dataset.fy),f=AX[0],l=AX[AX.length-1];rFrom=clampM(y+'-04',f,l);rTo=clampM((y+1)+'-03',f,l);range=presetOf();render();$('fig').scrollIntoView({behavior:'smooth',block:'center'})};
$('years').addEventListener('click',e=>pickFy(e.target.closest('tr.fy')));
$('years').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pickFy(e.target.closest('tr.fy'))}});
$('compSel').addEventListener('change',e=>{compF=e.target.value;sel=null;delArm=null;if(!editId)$('f-company').value=compF||companies()[0]||'';render()});
$('range').addEventListener('click',e=>{const b=e.target.closest('button');if(b){range=b.dataset.r;render()}});

/* ---------- CSV ---------- */
const HEAD=['年月','種別','企業名','残業時間',...PAY.map(a=>a[1]),...DED.map(a=>a[1]),...BEN.map(a=>a[1]),'総支給','控除計','手取り','実質手取り','メモ'];
const q=v=>{const s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const toCSV=()=>'﻿'+[HEAD,...[...rows].sort((a,b)=>a.month<b.month?-1:1).map(r=>{const c=calc(r);return[r.month,r.kind==='bonus'?'賞与':'給与',compOf(r),hasH(r.ot_hours)?num(r.ot_hours):'',...KEYS.map(k=>num(r[k])),c.pay,c.ded,c.net,c.real,r.memo||'']})].map(a=>a.map(q).join(',')).join('\r\n');
$('expBtn').onclick=()=>{if(!rows.length){$('ioMsg').textContent='書き出す明細がまだありません（サンプルは書き出されません）。';return}
  const url=URL.createObjectURL(new Blob([toCSV()],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='給与明細_'+today()+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  $('ioMsg').textContent='CSVを書き出しました。'};
function parseCSV(t){const out=[];let row=[],cur='',inq=false;t=t.replace(/^﻿/,'');
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(inq){if(ch==='"'){if(t[i+1]==='"'){cur+='"';i++}else inq=false}else cur+=ch}
    else if(ch==='"')inq=true;else if(ch===','){row.push(cur);cur=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;row.push(cur);out.push(row);row=[];cur=''}else cur+=ch}
  if(cur||row.length){row.push(cur);out.push(row)}return out.filter(r=>r.some(c=>c.trim()))}
function csvRows(text){const data=parseCSV(text);if(data.length<2)return{items:[],bad:0,err:'読み込める行がありません。'};
  const h=data[0].map(s=>s.trim()),idx=l=>h.indexOf(l);
  if(idx('年月')<0)return{items:[],bad:0,err:'1行目に「年月」の列が必要です。書き出したCSVと同じ形式にしてください。'};
  const items=[];let bad=0;
  for(const line of data.slice(1)){let m=String(line[idx('年月')]||'').trim().replace(/[\/.年]/g,'-').replace('月','');const p=m.split('-');if(p.length>=2)m=p[0]+'-'+p[1].padStart(2,'0');
    if(!validMonth(m)){bad++;continue}
    const r={month:m,kind:String(line[idx('種別')]||'').includes('賞')?'bonus':'salary',company:idx('企業名')>=0?String(line[idx('企業名')]||'').trim().slice(0,60):'',memo:idx('メモ')>=0?String(line[idx('メモ')]||'').slice(0,120):''};
    [...PAY,...DED,...BEN].forEach(([k,l])=>r[k]=idx(l)>=0?num(line[idx(l)]):0);
    const hc=idx('残業時間')>=0?String(line[idx('残業時間')]||'').trim():'';r.ot_hours=hc===''?null:Math.max(0,num(hc));
    if(!calc(r).pay){bad++;continue}items.push(r)}
  return{items,bad}}
$('impFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  if(mode!=='local'&&mode!=='cloud'){$('ioMsg').textContent='ログインしてから読み込んでください。';return}
  const {items,bad,err}=csvRows(await f.text());if(err){$('ioMsg').textContent=err;return}
  $('ioMsg').textContent='読み込んでいます…';
  try{await store.saveMany(items);$('ioMsg').textContent=items.length+'件を読み込みました'+(bad?'（'+bad+'行は形式が合わずスキップ）':'')+'。';editId=null;await reload()}
  catch(err2){$('ioMsg').textContent='読み込めませんでした：'+errText(err2)}});

/* ---------- auth + boot ---------- */
function showApp(on){$('app').hidden=!on;$('auth').hidden=on}
function offerMigration(){const local=loadLocal();const box=$('migrate');
  if(mode!=='cloud'||!local.length){box.hidden=true;return}
  $('migrateText').textContent=`このブラウザ内に、クラウド化する前の明細が${local.length}件あります。`;box.hidden=false}
$('migrateBtn').onclick=async()=>{const local=loadLocal();$('migrateBtn').disabled=true;
  try{await store.saveMany(local);try{localStorage.setItem(LS+'-backup',JSON.stringify(local));localStorage.removeItem(LS)}catch(e){}
    $('migrate').hidden=true;$('msg').textContent=local.length+'件をクラウドへ移しました。';await reload()}
  catch(err){$('migrateText').textContent='移せませんでした：'+errText(err)}
  $('migrateBtn').disabled=false};
async function setUser(u){
  if((u&&u.id)===(user&&user.id)&&mode!=='loading')return;
  user=u||null;rows=[];editId=null;
  if(!user){mode='auth';showApp(false);$('logoutBtn').hidden=true;$('migrate').hidden=true;setStatus('クラウド保存（ログインが必要です）');render();return}
  mode='cloud';showApp(true);$('logoutBtn').hidden=false;setStatus(user.email+' でログイン中・クラウドに保存');render();
  await reload();offerMigration();
}
let authBusy=false;
async function auth(kind){if(authBusy)return;const email=$('a-email').value.trim(),password=$('a-pass').value;
  if(!email||password.length<6){$('authMsg').textContent='メールアドレスと6文字以上のパスワードを入れてください。';return}
  authBusy=true;$('loginBtn').disabled=$('signupBtn').disabled=true;$('authMsg').textContent=kind==='up'?'登録しています…':'ログインしています…';
  try{
    if(kind==='up'){const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});if(error)throw error;
      $('authMsg').textContent=data.session?'登録しました。':'確認メールを送りました。メールのリンクを開いたあと、ここでログインしてください。'}
    else{const {error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;$('authMsg').textContent=''}
  }catch(err){$('authMsg').textContent=errText(err)}
  authBusy=false;$('loginBtn').disabled=$('signupBtn').disabled=false}
$('authForm').addEventListener('submit',e=>{e.preventDefault();auth('in')});
$('signupBtn').onclick=()=>auth('up');
$('logoutBtn').onclick=async()=>{await sb.auth.signOut()};

/* ホーム画面アプリ用：オフラインでも画面を開けるようにする（データは保存しない） */
if('serviceWorker' in navigator&&location.protocol==='https:')window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').catch(()=>{})});
clearForm();render();
if(CFG.supabaseUrl&&CFG.supabaseKey){
  if(!window.supabase){mode='local';showApp(true);setStatus('Supabaseのライブラリを読み込めませんでした');rows=loadLocal();render()}
  else{
    sb=window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    setStatus('接続しています…');
    sb.auth.onAuthStateChange((_ev,session)=>{setTimeout(()=>setUser(session?session.user:null),0)});
  }
}else{mode='local';showApp(true);setStatus('クラウド未設定：このブラウザ内に保存しています');rows=loadLocal();render()}
})();
