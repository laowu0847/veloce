import {appearance, languages, palettes, layouts, setAppearance, tr, localize} from './i18n.js';
import {browserTranslation} from './local-translation.mjs';
const root=document.querySelector('#app');
const icons={
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 0-4 2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-3-4-6-9-6Z"/><path d="M7 10h.01m3-3h.01m4 0h.01m3 3h.01"/>',
 logo:'<path d="M5 6h14v10H9l-4 3z"/><path d="M9 10h6m-6 3h4"/>',
 inbox:'<path d="M4 4h16v15H4zM4 13h5l1.5 2h3L15 13h5"/>',
 accounts:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M6 16c0-3 6-3 6 0m3-6h3m-3 4h3"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="m20 10 1 2-1 2-2 .5-.8 1.5.6 2-2 2-2-.6-1.5.8-.5 2h-2l-.5-2-1.5-.8-2 .6-2-2 .6-2-.8-1.5L2 14v-4l2-.5.8-1.5-.6-2 2-2 2 .6L9.5 4l.5-2h4l.5 2 1.5.8 2-.6 2 2-.6 2 .8 1.5z" transform="translate(1 1) scale(.9)"/>',
 down:'<path d="m6 9 6 6 6-6"/>', right:'<path d="m9 6 6 6-6 6"/>', back:'<path d="m14 6-6 6 6 6"/>',
 search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
 filter:'<path d="M4 7h16M7 12h10m-7 5h4"/><circle cx="8" cy="7" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
 check:'<path d="m5 12 4 4L19 6"/>', world:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z"/>',
 spark:'<path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z"/>',
 ig:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
 fb:'<path d="M14 21v-8h3l.5-4H14V7c0-1 1-1.5 2-1.5h2V2h-3c-3 0-5 2-5 5v2H7v4h3v8"/>',
 tt:'<path d="M13 3v12a4 4 0 1 1-4-4m4-8c1 3 3 5 6 5"/>',
 external:'<path d="M13 4h7v7m0-7-9 9m7 0v7H4V6h7"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
};
const brandMark='<span class="veloce-mark" aria-hidden="true"></span>';
const icon=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const userText=value=>esc(value).replace(/[^\x00-\x7F]/gu,c=>'&#'+c.codePointAt(0)+';');
const avatar=(name,color,size='')=>`<span class="avatar ${esc(color)} ${size}" aria-hidden="true">${esc(name.includes(' ')?name.split(' ').map(word=>word[0]).join('').slice(0,2):name.slice(-2))}</span>`;
const states={new:'未指派',active:'處理中',done:'已歸檔'};
const filters=['全部','未讀','我的','未指派','已歸檔'];
const employees=[['hsu','許庭瑜','主帳戶'],['lin','林予安','子帳戶'],['chen','陳柏宇','子帳戶'],['wu','吳佳穎','子帳戶']];
const dateFormat={format:at=>new Intl.DateTimeFormat(appearance().language,{month:'long',day:'numeric',weekday:'long'}).format(at)};
const timeFormat=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false});
const clock=at=>timeFormat.format(at);
let data, detail, selection, events, page='inbox', filter='全部', query='', accountFilter='', statusFilter='', menu='', accountQuery='', mobileChat=false, showDetails=false, offline=false;
let history=[], messageLimit=3, lastMessageCount=0, readTimer, draftTimers=new Map(), draftValues=new Map(), draftWrites=new Map(), composerVersion, sending=false, notice='', listScroll=0, refreshId=0;
let hiddenTranslations=new Set(), messageMatches=new Set(), searchTimer, refreshDeferred=false;
const deepLink=new URL(location.href).searchParams.get('demo');
const getAccount=id=>data?.accounts.find(a=>a.id===id);
const getStaff=id=>data?.staff.find(s=>s.id===id);
const privileged=()=>data.user.role==='主帳戶';
let token=sessionStorage.getItem('inbox-session');
let authConfig={mode:'demo',needsSetup:false}, authView='login', authError='', inviteResult=null, managedMembers=[];
let profileDraft=null, profileStatus='', profileSaving=false;
const composerKey=id=>data.user.id+'/'+id;
const tag=account=>`<span class="platform ${data.platforms[account.platform].icon}" title="${account.platform}">${icon(data.platforms[account.platform].icon,13)}</span>`;
const canReply=()=>detail && detail.owner===data.user.id && detail.state==='active' && !detail.blocked && !offline;
const endpoint=(id,action)=>'/api/conversations/'+id+(action?'/'+action:'');
async function api(path,payload){
  const headers=token?{Authorization:'Bearer '+token}:{};
  const res=await fetch(path,payload===undefined?{headers}:{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const value=await res.json();
  if(!res.ok) throw Object.assign(new Error(tr(value.error)),{status:res.status});
  return value;
}
function loginScreen(){
  if(authConfig.mode==='local'){
    if(location.pathname==='/dashboard')window.history.replaceState({},'', '/login');
    const view=authView==='setup'&&!authConfig.needsSetup?'login':authView;
    const signup=view!=='login';
    root.innerHTML=localize(`<main class="login"><div class="login-panel auth-panel"><a class="logo" href="/" aria-label="Veloce 首頁">${brandMark}</a>
      <h1>${{login:'登入工作區',setup:'建立主帳戶',accept:'接受子帳戶邀請'}[view]}</h1>
      <form id="auth-form" data-view="${view}">
        ${signup?'<label>姓名<input name="name" autocomplete="name" required maxlength="64"></label>':''}
        <label>電子郵件<input name="email" type="email" autocomplete="username" required maxlength="254"></label>
        ${view==='setup'&&authConfig.setupKeyRequired?'<label>工作區啟用碼<input name="setupKey" type="password" autocomplete="off" required></label>':''}
        ${view==='accept'?'<label>邀請碼<input name="code" autocomplete="off" required maxlength="48"></label>':''}
        <label>密碼<input name="password" type="password" autocomplete="${signup?'new-password':'current-password'}" ${signup?'minlength="12"':''} maxlength="128" required></label>
        ${signup?'<small>密碼須為 12 至 128 個字元</small>':''}
        <p id="auth-error" role="alert" ${authError?'':'hidden'}>${esc(authError)}</p>
        <button class="send" type="submit">${{login:'登入',setup:'建立主帳戶',accept:'建立子帳戶'}[view]}</button>
      </form>
      ${view==='setup'?'':`<button class="text-button auth-switch" data-act="auth-view" data-value="${signup?'login':'accept'}">${signup?'返回登入':'我有邀請碼'}</button>`}
      <div class="auth-links"><a href="/">返回網站</a>${view==='login'&&authConfig.needsSetup?'<a href="/register">註冊主帳戶</a>':''}${view==='login'&&!authConfig.needsSetup&&location.pathname==='/register'?'<small>此工作區已有主帳戶。請登入或使用邀請碼。</small>':''}</div>
    </div></main>`);
    return;
  }
  root.innerHTML=localize(`<div class="login"><div class="login-panel"><div class="logo">${brandMark}</div><h1>Veloce 社群收件匣</h1><p>選擇帳戶登入。不同分頁可各自登入主帳戶或子帳戶。</p><div class="demo-pill"><i></i> 展示模式</div><div class="login-options">${employees.map(([id,name,role])=>`<button data-act="login" data-value="${id}"><strong>${name}</strong><span>${role}</span>${icon('right')}</button>`).join('')}</div></div></div>`);
  document.title=tr('Veloce 社群收件匣');
}
function storeSession(session){
  token=session.token;
  sessionStorage.setItem('inbox-session',token);
}
async function connect(id){
  if(id) storeSession(await api('/api/login',{id}));
  if(deepLink) window.history.replaceState({},'',location.pathname);
  events?.abort();
  await refresh(true);
  if(!data)return;
  events=new AbortController();
  void listen(events.signal);
}
async function listen(signal){
  while(!signal.aborted){
    try{
      const reply=await fetch('/api/events',{headers:{Authorization:'Bearer '+token},signal});
      if(reply.status===401){data=null;loginScreen();return;}
      if(!reply.ok)throw new Error();
      offline=false;
      let buffer='';
      for await (const chunk of reply.body.pipeThrough(new TextDecoderStream())){
        if(signal.aborted)return;
        buffer+=chunk;
        const frames=buffer.split('\n\n');
        buffer=frames.pop();
        if(frames.some(frame=>frame.startsWith('data:')))void refresh();
      }
    }catch{if(signal.aborted)return;}
    offline=true;
    render();
    await new Promise(resolve=>setTimeout(resolve,1200));
  }
}
const inArchiveView=c=>(c.state==='done')===(filter==='已歸檔');
async function refresh(initial=false){
  const generation=++refreshId;
  try{
    const next=await api('/api/state');
    if(generation!==refreshId) return;
    data=next;
    if(authConfig.mode==='local'&&location.pathname!=='/dashboard')window.history.replaceState({},'', '/dashboard');
    if(accountFilter&&!getAccount(accountFilter)) accountFilter='';
    if(!selection || !data.conversations.some(c=>c.id===selection && inArchiveView(c))){
      selection=visibleRows()[0]?.id;
      menu='';
      detail=null;
      history=[]; messageLimit=3; lastMessageCount=0;
      composerVersion=undefined;
    }
    const selected=selection;
    let nextDetail=selected?await api(endpoint(selected)+'?limit='+messageLimit):null;
    if(nextDetail && lastMessageCount && nextDetail.before+nextDetail.messages.length>lastMessageCount){
      messageLimit=Math.min(120,messageLimit+nextDetail.before+nextDetail.messages.length-lastMessageCount);
      nextDetail=await api(endpoint(selected)+'?limit='+messageLimit);
    }
    if(generation!==refreshId || selected!==selection) return; detail=nextDetail; lastMessageCount=detail?detail.before+detail.messages.length:0;
    if(detail && (composerVersion===undefined || !(draftValues.get(composerKey(detail.id))??detail.draft))) composerVersion=detail.version;
    if(page==='settings' && authConfig.mode==='local' && privileged()){
      const directory=await api('/api/members');
      if(generation!==refreshId)return;
      managedMembers=directory.members;
    }
    if(!offline) scheduleRead();
    render(initial);
  }catch(error){
    if(generation!==refreshId)return;
    if(error.status===401){token=null;sessionStorage.removeItem('inbox-session');inviteResult=null;managedMembers=[];data=null;loginScreen();}
    else{offline=!error.status;notice=error.message;render();}
  }
}
function scheduleRead(){
  clearTimeout(readTimer);
  if(!detail || page!=='inbox' || (!mobileChat && matchMedia('(max-width: 720px)').matches) || document.hidden)return;
  const row=data.conversations.find(c=>c.id===detail.id);
  if(!row?.unread)return;
  const {id,before,messages}=detail;
  readTimer=setTimeout(async()=>{
    try{await api(endpoint(id,'read'),{seen:before+messages.length});await refresh();}
    catch{}
  },850);
}
let operationsDate='', operationsReport;
const operationsEndpoint=()=>'/api/operations'+(operationsDate?'?day='+encodeURIComponent(operationsDate):'');
const usd=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
function operationsPage(){
  if(!operationsReport)return '<main class="secondary"><h1>營運管理</h1><p>載入營運資料…</p></main>';
  const r=operationsReport;
  const scope=page==='ads';
  const table=(headers,rows)=>'<div class="ops-scroll"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const options=r.accounts.map(a=>'<option value="'+esc(a.id)+'">'+userText(a.name)+'</option>').join('');
  const convOptions=data.conversations.map(c=>'<option value="'+esc(c.id)+'">'+userText(getAccount(c.accountId)?.handle+' · '+c.name)+'</option>').join('');
  const effective=r.rows.filter(row=>row.effective);
  const counted=effective.filter(row=>r.accounts.some(a=>a.id===row.source&&a.hasData)).length;
  const spend=r.accounts.reduce((sum,a)=>sum+a.spend,0);
  const reportCards=[
    ['收到的私訊',r.rows.reduce((sum,row)=>sum+row.messages,0)],['新增對話',r.rows.filter(row=>row.newChat).length],
    ['有效新對話',effective.length],['平均取得成本',counted?usd(spend/counted):'—'],
  ];
  const workerRows=Object.entries(r.staff).map(([id,v])=>[userText(getStaff(id)?.name||id),v.count,Math.round(v.total/v.count/60000)+' 分鐘']);
  const platforms=[...new Set(r.rows.map(item=>item.platform))];
  const dashboard=`
    <div class="ops-metrics">${reportCards.map(([label,value])=>`<article><span>${label}</span><strong>${value}</strong></article>`).join('')}</div>
    <section><h2>平台比較</h2>${table(['平台','收到私訊','新增對話','有效新對話'],platforms.map(platform=>{
      const rows=r.rows.filter(row=>row.platform===platform);
      return [platform,rows.reduce((sum,row)=>sum+row.messages,0),rows.filter(row=>row.newChat).length,rows.filter(row=>row.effective).length];
    }))}</section>
    <section><h2>員工首次回覆</h2>${table(['員工','已回覆新對話','平均回覆時間'],workerRows)}</section>
    <div class="ops-grid">
      <section><h2>有效對話與廣告來源</h2><form data-operations="label">
        <label>對話<select name="conversation" required><option value="">選擇對話</option>${convOptions}</select></label>
        <label>來源廣告帳號<select name="source"><option value="">未標記</option>${options}</select></label>
        <label>活動或廣告編號<input name="campaign" maxlength="100"></label>
        <label><input type="checkbox" name="effective"> 列為有效對話</label><button class="send">儲存標記</button>
      </form></section>
      <section><h2>重複聯絡人</h2><form data-operations="contact">
        <label>對話<select name="conversation" required><option value="">選擇對話</option>${convOptions}</select></label>
        <label>同一聯絡人的另一則對話<select name="other" required><option value="">選擇對話</option>${convOptions}</select></label>
        <label><input type="checkbox" name="remove"> 解除關聯</label><button class="send">儲存關聯</button>
      </form><ul>${r.contacts.map(link=>`<li>${link.ids.map(id=>userText(data.conversations.find(c=>c.id===id)?.name||id)).join(' ↔ ')}</li>`).join('')}</ul></section>
    </div>
    <section><h2>對話明細</h2>${table(['對話','平台','私訊','有效新對話','來源','活動'],r.rows.map(row=>[
      userText(row.name),row.platform,row.messages,row.effective?'是':'—',userText(r.accounts.find(a=>a.id===row.source)?.name||'—'),userText(row.campaign||'—')
    ]))}</section>
    <section><h2>員工操作紀錄</h2>${table(['時間','員工','操作','對象'],[...r.audit,...r.employeeAudit].sort((a,b)=>b.at-a.at).slice(0,50).map(item=>[
      new Date(item.at).toLocaleString(), userText(getStaff(item.by)?.name||item.by||'系統'),
      ({account:'更新廣告帳號',spend:'更新每日成效',label:'更新對話標記',contact:'更新聯絡人關聯',send:'送出回覆',complete:'歸檔',reopen:'移回收件匣','account-assignment':'分配社群帳號'})[item.action]||userText(item.action),userText(item.ref||item.conversationId||'')
    ]))}</section>`;
  const ads=`
    <div class="ops-grid">
      <section><h2>登錄廣告帳號</h2><form data-operations="account">
        <label>平台<select name="platform"><option>Meta</option><option>TikTok</option></select></label>
        <label>廣告帳號名稱<input name="name" required maxlength="100"></label>
        <label>平台帳號編號<input name="externalId" required inputmode="numeric" pattern="[0-9]{3,32}"></label>
        <label>每日預算上限（USD）<input name="budget" type="number" required min="0" max="10000000" step=".01" value="0"></label>
        <button class="send">儲存帳號</button>
      </form></section>
      <section><h2>登錄每日素材成效</h2><form data-operations="spend">
        <label>廣告帳號<select name="account" required><option value="">選擇帳號</option>${options}</select></label>
        <label>素材名稱或編號<input name="creative" required maxlength="100"></label>
        <label>當日花費（USD）<input name="spend" type="number" required min="0" max="10000000" step=".01"></label>
        <label>平台成效數<input name="results" type="number" required min="0" max="1000000000" step="1"></label>
        <button class="send">儲存成效</button>
      </form></section>
    </div>
    <section><h2>每日消費</h2>${table(['廣告帳號','平台','當日花費','預算上限','提醒'],r.accounts.map(a=>[userText(a.name)+' · '+esc(a.externalId),a.platform,a.hasData?usd(a.spend):'—',a.budget?usd(a.budget):'—',[a.overBudget?'超出預算':'',a.anomaly?'高於近期平均兩倍':''].filter(Boolean).join('、')||'—']))}<p>異常提醒比較前七天已登錄日期，至少需要三天資料。</p></section>
    <section><h2>素材成效排名</h2>${table(['素材','帳號','成效數','花費','每筆成效成本'],r.creatives.map(a=>[userText(a.creative),userText(r.accounts.find(x=>x.id===a.account)?.name),a.results,usd(a.spend),a.results?usd(a.spend/a.results):'—']))}</section>`;
  return `<main class="secondary ops"><header class="accounts-heading"><div><h1>${scope?'廣告管理':'營運報表'}</h1><p>${scope?'廣告花費目前由管理員登錄。Meta 與 TikTok 廣告 API 尚未啟用。':'以 UTC+8 統計。取得成本以當日已登錄花費除以可歸因的有效新對話。'}</p></div>
    <div class="ops-tools"><label>日期 <input id="operations-date" type="date" value="${esc(r.day)}"></label>${scope?'':'<button class="outline" data-act="operations-export">匯出 Excel</button>'}</div>
    </header>${notice?`<p role="status">${userText(notice)}</p>`:''}${scope?ads:dashboard}</main>`;
}

let instagramAds;
const adNumber=amount=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(amount/100);
function instagramAdsPage(){
  const model=instagramAds;
  return `<main class="secondary ops"><header><h1>Instagram 私訊廣告</h1><p>廣告目的地為 Instagram Direct。先建立暫停的廣告，確認總預算後再啟用。</p></header>
    ${notice?`<p role="status">${userText(notice)}</p>`:''}
    ${!model?.configured?'<section><p>尚未設定 Meta 廣告授權。</p></section>':!model.accounts.length?'<section><p>請先在「社群帳號」連接可收發私訊的 Instagram 帳號。</p></section>':`
      <section><h2>建立暫停廣告</h2><form id="instagram-ad-form" class="ops-grid">
        <label>Instagram 帳號<select name="instagram" required>${model.accounts.map(account=>`<option value="${esc(account.id)}">${userText(account.handle)}</option>`).join('')}</select></label>
        <label>Meta 廣告帳號 ID（USD）<input name="account" inputmode="numeric" required pattern="[0-9]{3,32}"></label>
        <label>綁定的 Facebook 粉絲專頁 ID<input name="page" inputmode="numeric" required pattern="[0-9]{3,32}"></label>
        <label>廣告名稱<input name="name" maxlength="100" required></label>
        <label>投放國家代碼<input name="countries" placeholder="US" required></label>
        <label>總預算（USD）<input name="budget" type="number" min="1" max="1000000" step=".01" required></label>
        <label>結束時間（此電腦時區）<input name="end" type="datetime-local" required></label>
        <label>廣告圖片（JPG 或 PNG，最多 4 MB）<input name="image" type="file" accept="image/jpeg,image/png" required></label>
        <label>廣告文案<textarea name="message" maxlength="1000" required></textarea></label>
        <label><input name="standard" type="checkbox" required> 此廣告適用一般類別</label>
        <button class="send">送到 Meta 並保持暫停</button>
      </form></section>`}
    <section><h2>廣告紀錄</h2>${model?.ads.length?model.ads.map(ad=>`<article class="ops-ad">
      <strong>${userText(ad.name)}</strong><p>${userText(ad.handle)} · ${adNumber(ad.budget)} · ${esc(ad.countries.join(', '))} · ${esc(new Date(ad.end).toLocaleString())}</p>
      <p>${({paused:'已暫停',submitted:'已送出啟用',creating:'建立中',rejected:'Meta 拒絕',unknown:'待核對',activating:'啟用中',pausing:'暫停中'})[ad.state]||''}
      ${ad.metaStatus?' · '+userText(ad.metaStatus):''} ${ad.ids.ad?' · 廣告 ID '+esc(ad.ids.ad):''}</p>
      ${ad.error?`<p>${userText(ad.error)}</p>`:''}
      ${ad.state==='paused'&&ad.ids.ad?`<button class="send" data-act="ig-ad-activate" data-value="${esc(ad.id)}">確認啟用投放</button>`:''}
      ${ad.ids.campaign&&ad.state!=='paused'?`<button class="outline" data-act="ig-ad-pause" data-value="${esc(ad.id)}">暫停投放</button>`:''}
      ${ad.ids.ad?`<button class="outline" data-act="ig-ad-status" data-value="${esc(ad.id)}">查詢 Meta 狀態</button>`:''}
    </article>`).join(''):'<p>尚無廣告。</p>'}</section>
  </main>`;
}

function navigation(){
  return `<nav class="rail" aria-label="主要導覽"><button class="logo" title="Veloce 收件匣" aria-label="Veloce 收件匣" data-act="nav" data-value="inbox">${brandMark}</button>
  <div class="rail-items">${[['inbox','inbox','收件匣'],['accounts','accounts','帳號'],['settings','gear','設定'],...(privileged()?[['ads','accounts','廣告管理'],['instagramAds','spark','Instagram 私訊廣告'],['reports','download','營運報表']]:[])].map(([value,glyph,label])=>`<button class="rail-button ${page===value?'selected':''}" data-act="nav" data-value="${value}" title="${label}" aria-label="${label}" ${page===value?'aria-current="page"':''}>${icon(glyph,21)}</button>`).join('')}</div>
  <button class="profile" data-act="menu" data-value="profile" title="切換展示員工" aria-label="切換展示員工">${avatar(data.user.name,data.user.color,'small')}<i></i></button></nav>`;
}
function topbar(){
  const title={inbox:'收件匣',accounts:'社群帳號',settings:'設定',ads:'廣告管理',instagramAds:'Instagram 私訊廣告',reports:'營運報表'}[page];
  return `<header class="topbar"><div class="breadcrumb"><strong class="veloce-wordmark">Veloce</strong>${icon('right',13)}<span>${title}</span></div><div class="top-actions"><span class="demo-pill"><i></i> ${authConfig.mode==='local'?'本機工作區':'展示模式'}</span><span class="top-divider"></span><button class="user-chip" data-act="menu" data-value="profile">${avatar(data.user.name,data.user.color,'tiny')}<span>${userText(data.user.name)}</span>${icon('down',13)}</button></div></header>`;
}
function visibleRows(){
  const needle=query.trim().toLocaleLowerCase();
  return data.conversations.filter(c=>{
    const a=getAccount(c.accountId);
    return a && inArchiveView(c) && (!accountFilter||accountFilter===a.id) && (!statusFilter||c.state===statusFilter)
      && (filter==='全部'||filter==='已歸檔'||filter==='未讀'&&c.unread||filter==='我的'&&c.owner===data.user.id||filter==='未指派'&&!c.owner)
      && (!needle||messageMatches.has(c.id)||[c.name,c.last?.text,c.last?.translation,a.handle,a.alias].some(value=>value?.toLocaleLowerCase().includes(needle)));
  });
}
function rows(){
  const items=visibleRows();
  return items.length?items.map(c=>{
    const a=getAccount(c.accountId);
    return `<button class="row ${c.id===selection?'active':''}" data-act="open" data-value="${c.id}" ${c.id===selection?'aria-current="true"':''}>
      ${avatar(c.name,c.color)}<span class="row-body"><span class="row-top"><strong title="${userText(c.name)}">${userText(c.name)}</strong><time>${clock(c.at)}</time></span>
      <span class="row-preview"><span>${c.last?.text?userText(c.last.text):esc(c.last?.type||'尚無訊息')}</span>${c.unread?`<b class="unread">${c.unread}</b>`:''}</span>
      <span class="row-account">${tag(a)}<span title="${userText(a.handle)}">${userText(a.handle)}</span>${c.state==='done'?'<small class="row-done">已歸檔</small>':''}</span></span>
    </button>`;
  }).join(''):'<div class="empty small-empty">沒有符合條件的對話</div>';
}
function inbox(){
  const selected=getAccount(accountFilter);
  return `<main class="inbox ${mobileChat?'show-chat':''}"><section class="list-pane" aria-label="對話清單"><div class="list-head">
    <div class="section-title"><h1>收件匣</h1><span class="count" id="row-count">${visibleRows().length}</span></div>
    <button class="account-select" data-act="menu" data-value="accounts" aria-expanded="${menu==='accounts'}"><span>${selected?tag(selected):icon('accounts',17)}<strong>${selected?userText(selected.handle):tr('全部帳號')}</strong></span>${icon('down',15)}</button>
    <div class="search-wrap"><label class="search">${icon('search',17)}<input id="query" type="search" placeholder="搜尋對話或訊息" aria-label="搜尋對話或訊息" value="${userText(query)}"></label><button class="icon-btn" data-act="menu" data-value="filters" aria-label="更多篩選" title="更多篩選">${icon('filter',17)}</button></div>
    <div class="tabs" aria-label="快速篩選">${filters.map(value=>`<button class="${filter===value?'picked':''}" aria-pressed="${filter===value}" data-act="filter" data-value="${value}">${value}</button>`).join('')}</div>
  </div><div class="rows" id="rows">${rows()}</div></section>${chat()}</main>`;
}
const localTranslation=browserTranslation(globalThis);
const localResults=new Map();
let localEnabled=localStorage.getItem('veloce-local-translation')==='1';
let localLoading=false, localError=false;
const localKey=(c,m)=>[data.user.id,c.id,m.id,data.language].join('/');
const useLocal=a=>a?.mode==='receive'&&!data.liveTranslation;
const hasText=m=>m.text&&/\p{L}/u.test(m.text)&&!/^https?:\/\/\S+$/i.test(m.text.trim());
function localTranslationControl(){
  if(!localTranslation.supported)return '<span>請用支援本機翻譯的電腦版瀏覽器</span>';
  if(localLoading)return '<span role="status">正在準備翻譯…</span>';
  if(localError)return '<button class="simulate" data-act="enable-local-translation">重試下載語言包</button>';
  if(!localEnabled)return '<button class="simulate" data-act="enable-local-translation">啟用自動翻譯</button>';
  if(detail && [...history,...detail.messages].some(m=>localResults.get(localKey(detail,m))?.state==='download')){
    return '<button class="simulate" data-act="enable-local-translation">下載語言包</button>';
  }
  return '<span>本機自動翻譯已啟用</span>';
}
function translateVisibleMessages(){
  if(!localEnabled||localLoading||!localTranslation.supported||!detail||page!=='inbox'||!useLocal(getAccount(detail.accountId)))return;
  const c=detail, language=data.language;
  const jobs=[];
  for(const m of [...history,...c.messages]){
    const key=localKey(c,m);
    if(!hasText(m)||localResults.has(key))continue;
    localResults.set(key,{state:'pending'});
    jobs.push(localTranslation.translate(m.text,language)
      .then(result=>{if(localResults.has(key))localResults.set(key,result);})
      .catch(()=>{if(localResults.has(key))localResults.set(key,{state:'failed'});}));
  }
  if(jobs.length)void Promise.all(jobs).then(()=>{if(data&&detail?.id===c.id&&page==='inbox')render();});
}
function message(m,c,a){
  const outgoing=m.direction==='out', person=outgoing?getStaff(m.by):null;
  const hidden=hiddenTranslations.has(c.id+'/'+m.id);
  const local=useLocal(a)&&localEnabled?localResults.get(localKey(c,m)):null;
  const translation=local?.translation||m.translation;
  return `<div class="message ${outgoing?'out':'in'}" data-message="${esc(m.id)}">
    ${outgoing?'':avatar(c.name,c.color,'small')}
    <div class="message-content"><div class="bubble">
      ${m.type?`<div class="media-label">${tr(m.type)}</div><a href="${data.platforms[a.platform].url}" target="_blank" rel="noopener">在官方收件匣查看 ${icon('external',13)}</a>`:`<div class="message-text">${userText(m.text)}</div>`}
      ${translation?`<div class="translation"><button data-act="translation" data-value="${esc(c.id+'/'+m.id)}" aria-expanded="${!hidden}">${icon('world',14)} 譯文 ${icon(hidden?'right':'down',12)}</button>${hidden?'':`<div>${userText(translation)}</div>`}</div>`:m.translationState==='pending'?'<div class="translation">翻譯處理中…</div>':m.translationState==='failed'?`<div class="translation">翻譯失敗 <button data-act="retry" data-value="${esc(m.id)}">重試</button></div>`:''}
      ${a.mode==='receive' && m.text && /\p{L}/u.test(m.text) && !/^https?:\/\/\S+$/i.test(m.text.trim()) && !m.translation && (!m.translationState || m.translationState==='ready'&&m.language!==data.language) ? `<div class="translation">${data.liveTranslation?`<button data-act="translate" data-value="${esc(m.id)}">${icon('world',14)} 翻譯</button>` : local?.state==='failed'?'本機翻譯失敗':local?.state==='unavailable'?'這個語言組合無法翻譯':''}</div>`:''}
    </div><div class="message-meta">${outgoing?`${esc(person?.name||'員工')} · `:''}${clock(m.at)}${outgoing?` <span>${icon(m.status==='unknown'?'info':'check',13)} ${m.status==='accepted'?'已送出':m.status==='unknown'?'結果待確認':'模擬送出'}</span>`:''}</div></div></div>`;
}
function chat(){
  const c=detail, a=c&&getAccount(c.accountId);
  if(!c||!a)return '<section class="chat empty">選擇一則對話開始</section>';
  const owner=getStaff(c.owner);
  const draft=draftValues.get(composerKey(c.id))??c.draft;
  const changed=(composerVersion!==c.version)&&(draft.length>0);
  const reason=c.blocked?tr(c.blocked):(offline?'連線中斷，草稿會保留在此視窗':c.state==='done'?'對話已歸檔，請移回收件匣後回覆':!owner?'請先分配承接人':c.owner!==data.user.id?tr('目前由 {name} 處理',{name:owner.name}):'');
  const all=[...history.filter(m=>!c.messages.some(item=>item.id===m.id)),...c.messages];
  const displayed=all;
  const before=Math.max(0,c.before-history.length);
  return `<section class="chat" aria-label="對話">
  <header class="chat-head"><button class="icon-btn back" data-act="back" aria-label="返回對話清單">${icon('back')}</button>
  <button class="contact" data-act="details" aria-expanded="${showDetails}">${avatar(c.name,c.color)}<span><strong title="${userText(c.name)}">${userText(c.name)} ${icon('down',13)}</strong><span>${tag(a)} ${a.platform}<i></i><b title="${userText(a.handle)}">${userText(a.handle)}</b></span></span></button>
  <div class="chat-actions"><a class="icon-btn export" href="${endpoint(c.id,'export')}" download aria-label="匯出文字檔" title="匯出文字檔">${icon('download',18)}</a><button class="owner" data-act="${privileged()?'account-assignment':''}" title="承接人" ${privileged()?'':'disabled'}><span>承接人</span>${owner?avatar(owner.name,owner.color,'tiny'):''}<strong>${owner?userText(owner.name):'未指派'}</strong>${icon('down',13)}</button><button class="icon-btn" data-act="menu" data-value="actions" aria-label="對話操作" title="對話操作">${icon('more',19)}</button></div></header>
  <div class="conversation-status"><span class="status ${c.state}"><i></i>${states[c.state]}</span><div>${a.mode==='ready'?`<button class="simulate" data-act="menu" data-value="simulate">${icon('spark',14)} 模擬來訊</button>`:useLocal(a)?localTranslationControl():''}</div></div>
  <div class="timeline" id="timeline" role="log" aria-label="訊息歷史">
    <div class="thread"><div class="history-line">${before>0?'<button class="text-button" data-act="history">載入更早訊息</button>':''}</div>
    ${displayed.map((m,i)=>`<div>${i===0||dateFormat.format(displayed[i-1].at)!==dateFormat.format(m.at)?`<div class="date"><span></span><time>${dateFormat.format(m.at)}</time><span></span></div>`:''}${message(m,c,a)}</div>`).join('')}
  </div></div>
  <footer class="composer-area">
    ${c.awaitingInstagramSend?`<div class="notice"><a href="${data.platforms[a.platform].url}" target="_blank" rel="noopener">開啟官方收件匣</a>${owner?.id===data.user.id?'<button data-act="acknowledge-send">我已核對，恢復回覆</button>':''}</div>`:''}
    ${notice||changed?`<div class="notice" role="status">${icon('info',16)}<span>${esc(notice||tr('對話有新變動，請確認後再送出。'))}</span>${changed?'<button data-act="confirm">確認最新內容</button>':'<button data-act="dismiss" aria-label="關閉提示">'+icon('close',15)+'</button>'}</div>`:''}
    <div class="composer"><div class="reply-identity">${tag(a)}<span>${tr('以 {account} 回覆',{account:'<strong>'+a.platform+' · '+userText(a.handle)+'</strong>'})}</span></div>
    <textarea id="draft" aria-label="回覆訊息" maxlength="4000" placeholder="${esc(reason||tr('輸入回覆…'))}" ${!canReply()&&!offline&&!draft?'disabled':''}>${userText(draft)}</textarea>
    <div class="composer-footer"><span>${esc(reason||'Enter 送出 · Shift + Enter 換行')}</span><button class="send" id="send" data-act="send" ${!canReply()||!draft.trim()||changed||sending?'disabled':''}>${icon('send',16)} 送出回覆</button></div></div>
  </footer>
  ${showDetails?`<aside class="drawer"><div><h2>對話資料</h2><button class="icon-btn" data-act="details" aria-label="關閉對話資料">${icon('close')}</button></div><dl><dt>聯絡人</dt><dd>${userText(c.name)}</dd><dt>接收帳號</dt><dd>${a.platform} · ${userText(a.handle)}</dd><dt>負責人</dt><dd>${owner?userText(owner.name):'未指派'}</dd></dl><h3>操作紀錄</h3>${c.history.length?c.history.slice().reverse().map(item=>`<p>${clock(item.at)} · ${userText(getStaff(item.by)?.name)} · ${{send:'送出回覆',claim:'認領',assign:'轉交','account-assignment':'重新分配社群帳號',complete:'歸檔',reopen:'移回收件匣'}[item.action]}</p>`).join(''):'<p>尚無操作紀錄</p>'}</aside>`:''}</section>`;
}
let instagramChoices=[];
const instagramDesktop=/Electron\//i.test(navigator.userAgent);
function instagramConnectPanel(){
  if(!privileged()||authConfig.mode!=='local')return '';
  if(instagramDesktop)return '<p>請在瀏覽器開啟 Veloce 以連接 Instagram。</p>';
  if(!data.instagramOnboarding)return '<p>Instagram 官方授權尚未設定。</p>';
  if(!instagramChoices.length)return '';
  return '<section><h2>選擇已授權的 Instagram 帳號</h2>'+instagramChoices.map(account=>
    '<p><button class="send" data-act="instagram-connect" data-value="'+esc(account.id)+'">連接 '+userText('@'+account.username)+'</button></p>'
  ).join('')+'</section>';
}
function accountsPage(){
  return `<main class="secondary"><div class="accounts-heading"><div><h1>社群帳號</h1><p>${privileged()?'分配社群帳號給子帳戶，讓承接人直接處理該帳號的對話。':'查看你承接的社群帳號。'}</p></div>${authConfig.mode==='demo'?'<button class="send" data-act="menu" data-value="add-account">加入展示帳號</button>':privileged()&&data.instagramOnboarding&&!instagramDesktop?'<button class="send" data-act="instagram-start">連接 Instagram</button>':''}</div>
    ${instagramConnectPanel()}
    ${notice?`<div class="notice account-notice" role="status">${esc(notice)}</div>`:''}
    <label class="search account-page-search">${icon('search')}<input id="account-page-query" type="search" aria-label="搜尋平台、帳號或別名" placeholder="搜尋平台、帳號或別名" value="${userText(accountQuery)}"></label><div id="account-table">${accountTable()}</div></main>`;
}
function matchingAccounts(){
  return data.accounts.filter(a=>[a.handle,a.platform,a.alias].some(v=>v.toLocaleLowerCase().includes(accountQuery.trim().toLocaleLowerCase())));
}
function accountTable(){
  return `<div class="account-table assignment-table">${matchingAccounts().map(a=>`<article><span class="account-name">${tag(a)}<span><strong>${userText(a.handle)}</strong><small>${a.platform} · ${userText(a.alias)}</small></span></span>
    <span class="status ${['ready','receive'].includes(a.mode)?'active':a.mode==='expired'?'expired':'done'}"><i></i>${{ready:'模擬 API',receive:a.canSend?'Instagram 收發':'Webhook 收訊',expired:'授權失效',web:'官網操作'}[a.mode]}</span>
    ${privileged()?`<label class="assignment-control">承接人<select data-assignment="${a.id}" aria-label="${tr('承接人')} · ${userText(a.handle)}">
      <option value="">未分配</option>${data.staff.filter(person=>!person.disabled).map(person=>`<option value="${person.id}" ${a.assignee===person.id?'selected':''}>${userText(person.name)} · ${tr(person.role)}</option>`).join('')}
    </select></label>`:`<span class="account-cap">由你承接</span>`}
    <a href="${data.platforms[a.platform].url}" target="_blank" rel="noopener">開啟官方收件匣 ${icon('external',14)}</a>
  </article>`).join('')||'<p class="empty">目前沒有符合條件的社群帳號</p>'}</div>`;
}
function appearancePanel(){
  const current=appearance();
  return `<section class="appearance"><h2>${icon('palette',18)} 介面外觀</h2>
  <div class="appearance-controls">
    <label for="ui-language">介面語言 <select id="ui-language">${languageOptions(current.language)}</select></label>
    <fieldset class="layout-field"><legend>介面主題</legend><div class="layout-options">
      ${layouts.map(([id,label])=>`<button class="layout-card" data-act="layout" data-value="${id}" aria-pressed="${current.layout===id}">
        <span class="layout-preview" data-preview="${id}" aria-hidden="true"><i></i><b></b><em></em></span><strong>${label}</strong>
      </button>`).join('')}
    </div></fieldset>
    <fieldset><legend>主題配色</legend><div class="swatches">
      ${palettes.map(([id,label])=>`<button class="swatch" data-act="theme" data-value="${id}" aria-pressed="${current.theme===id}">
        <span class="swatch-dot" data-palette="${id}">${current.theme===id?icon('check',15):''}</span><span>${label}</span></button>`).join('')}
    </div></fieldset>
  </div></section>`;
}
function languageOptions(selected){
  return languages.map(([id,label])=>`<option value="${id}" ${selected===id?'selected':''}>${label}</option>`).join('');
}
function membershipPanel(){
  return `<section class="membership"><h2>子帳戶管理</h2><form id="invite-form">
    <label>受邀者電子郵件<input name="email" type="email" required maxlength="254"></label>
    <button class="send" type="submit">建立邀請碼</button>
  </form><p id="member-notice" role="status" ${notice?'':'hidden'}>${esc(notice)}</p>
  ${inviteResult?`<div class="invite-result"><strong>請將邀請碼交給受邀者</strong><label>一次性邀請碼<input readonly value="${esc(inviteResult.code)}"></label><small>有效期限為 24 小時。受邀者可在登入頁選「我有邀請碼」。</small></div>`:''}
  <div class="member-list">${managedMembers.map(member=>`<article><div><strong>${userText(member.name)}</strong><small>${userText(member.email)}</small></div><span class="status">${member.disabled?'已停用':member.role}</span>
    ${member.role==='子帳戶'?`<button class="outline" data-act="member-status" data-value="${member.id}" data-disable="${!member.disabled}">${member.disabled?'重新啟用':'停用子帳戶'}</button>`:''}</article>`).join('')}</div></section>`;
}
function profileForm(){
  return `<form id="profile-form"><label for="profile-name">顯示名稱<input id="profile-name" name="name" autocomplete="name" required maxlength="64" value="${userText(profileDraft??data.user.name)}"></label>
    <button class="send" type="submit" ${profileSaving?'disabled':''}>儲存名稱</button>
    <p role="status" aria-live="polite" ${profileStatus?'':'hidden'}>${esc(profileStatus)}</p></form>`;
}
function settingsPage(){
  return `<main class="secondary"><h1>設定</h1><p>管理展示環境與員工權限。</p><div class="settings-grid">
  ${appearancePanel()}
  ${authConfig.mode==='local'&&privileged()?membershipPanel():''}
  ${authConfig.mode==='demo'?`<section><h2>展示情境</h2><p>切換後，所有展示員工都會看到更新。</p><label>帳號數量 <select id="large" ${privileged()?'':'disabled'}><option value="false">少量帳號</option><option value="true" ${data.large?'selected':''}>50 個帳號</option></select></label></section>`:''}
  <section><h2>訊息翻譯</h2><p>${authConfig.mode==='demo'?'展示模式可翻譯內建示例。此設定套用於後續收訊與回覆。':data.liveTranslation?'新收到的訊息與已送出的回覆會自動翻譯。舊訊息可在對話中手動翻譯。':'譯文在此瀏覽器產生。首次使用需要下載語言包。'}</p>${authConfig.mode==='local'&&!data.liveTranslation?localTranslationControl():''}<label>目標語言 <select id="language" ${privileged()?'':'disabled'}>${languageOptions(data.language)}</select></label>${privileged()?'':'<p>由主帳戶調整。</p>'}</section>
  <section><h2>${authConfig.mode==='local'?'目前帳戶':'展示員工'}</h2><p>${tr('目前以 {name}（{role}）操作。',{name:userText(data.user.name),role:tr(data.user.role)})}</p>${authConfig.mode==='local'?profileForm():'<button class="outline" data-act="menu" data-value="profile">切換展示員工</button>'}</section>
  </div></main>`;
}
function menuHtml(){
  if(!menu)return '';
  const option=(act,value,label,selected=false)=>`<button class="menu-option" data-act="${act}" data-value="${esc(value)}"><span>${label}</span>${selected?icon('check',15):''}</button>`;
  let content='';
  if(menu==='add-account')content=`<h3>加入展示帳號</h3><form id="add-account-form">
    <label>平台<select name="platform">${Object.keys(data.platforms).map(name=>`<option>${name}</option>`).join('')}</select></label>
    <label>社群帳號名稱<input name="handle" maxlength="80" required placeholder="@account"></label>
    <label>顯示名稱<input name="alias" maxlength="80"></label>
    <p>此處僅建立展示帳號。真實帳號需經平台授權。</p>
    <button class="send" type="submit">加入帳號</button></form>`;
  if(menu==='profile'&&authConfig.mode==='local')content='<h3>'+userText(data.user.name)+'</h3>'+option('logout','','登出');
  if(menu==='profile'&&authConfig.mode==='demo')content='<h3>展示員工</h3>'+employees.map(([id,name,role])=>option('switch',id,userText(name)+'　<small>'+tr(role)+'</small>',data.user.id===id)).join('')+option('logout','','結束展示工作階段');
  if(menu==='accounts')content=`<label class="search">${icon('search',16)}<input id="account-query" type="search" placeholder="搜尋平台、名稱或別名" value="${userText(accountQuery)}"></label><div id="account-options">${accountOptions()}</div>`;
  if(menu==='filters') content='<h3>團隊處理狀態</h3>'+[['','所有狀態'],...Object.entries(states).filter(([id])=>id!=='done')].map(([id,label])=>option('status',id,label,statusFilter===id)).join('');
  if(menu==='actions') content='<h3>對話操作</h3><a class="menu-option" download href="'+endpoint(detail.id,'export')+'">匯出文字檔</a>'+option('details','','查看對話資料')+(detail&&(privileged()||detail.owner===data.user.id)?option(detail.state==='done'?'reopen':'complete','',detail.state==='done'?'移回收件匣':'歸檔對話'):'');
  if(menu==='simulate') content='<h3>接收展示訊息</h3>'+[['1','英文來訊'],['3','法文來訊'],['6','西文來訊'],['video','影片來訊']].map(([id,label])=>option('simulate',id,label)).join('');
  return `<div class="menu-shade" data-act="dismiss-menu"></div><section class="popover pop-${menu}" id="popover" aria-label="選單">${content}</section>`;
}
function accountOptions(){
  return (!accountQuery?'<button class="menu-option" data-act="account" data-value="">全部帳號</button>':'')+matchingAccounts().map(a=>`<button class="menu-option" data-act="account" data-value="${a.id}">${tag(a)}<span><strong>${userText(a.handle)}</strong><small>${a.platform} · ${userText(a.alias)}</small></span>${a.id===accountFilter?icon('check',15):''}</button>`).join('');
}
let anchor, renderedSelection;
function render(bottom=false){
  if(composing){refreshDeferred=true;return;}
  if(!data)return;
  const timeline=document.querySelector('#timeline');
  const previousTop=timeline?.scrollTop;
  const nearBottom=!timeline||timeline.scrollHeight-timeline.clientHeight-timeline.scrollTop<50;
  const active=document.activeElement;
  const focusId=active?.id;
  const caret=focusId==='draft'?[active.selectionStart,active.selectionEnd]:null;
  const list=document.querySelector('#rows');
  if(list)listScroll=list.scrollTop;
  document.title=tr('Veloce 社群收件匣');
  root.innerHTML=localize(navigation()+`<div class="workspace">${topbar()}${page==='inbox'?inbox():page==='accounts'?accountsPage():page==='settings'?settingsPage():page==='instagramAds'?instagramAdsPage():operationsPage()}</div>`+menuHtml());
  translateVisibleMessages();
  const newList=document.querySelector('#rows');
  if(newList)newList.scrollTop=listScroll;
  const next=document.querySelector('#timeline');
  if(next)next.scrollTop=bottom||nearBottom||renderedSelection!==selection?next.scrollHeight:previousTop||0;
  renderedSelection=selection;
  if(menu&&anchor){
    const pop=document.querySelector('#popover');
    const left=Math.max(8,Math.min(anchor.left,innerWidth-pop.offsetWidth-8));
    const below=anchor.bottom+7;
    pop.style.left=left+'px';
    pop.style.top=(below+pop.offsetHeight<innerHeight?below:Math.max(8,anchor.top-pop.offsetHeight-7))+'px';
  }
  const target=focusId&&document.getElementById(focusId);
  if(target){target.focus({preventScroll:true});if(caret)target.setSelectionRange(...caret);}
}
function flushDraft(key,id){
  clearTimeout(draftTimers.get(key));
  const text=draftValues.get(key);
  if(text===undefined)return Promise.resolve();
  const pending=(draftWrites.get(key)||Promise.resolve()).catch(()=>{}).then(()=>api(endpoint(id,'draft'),{text}));
  draftWrites.set(key,pending);
  return pending;
}
function updateDraft(el){
  const id=selection,key=composerKey(id);
  draftValues.set(key,el.value);
  clearTimeout(draftTimers.get(key));
  draftTimers.set(key,setTimeout(()=>void flushDraft(key,id).catch(()=>{}),250));
  document.querySelector('#send').disabled=!canReply()||!el.value.trim()||sending||composerVersion!==detail.version;
}
let composing=false;
root.addEventListener('compositionstart',e=>{if(e.target.id==='draft')composing=true;});
root.addEventListener('compositionend',()=>{
  composing=false;
  if(refreshDeferred){refreshDeferred=false;requestAnimationFrame(()=>render());}
});
root.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&menu){menu='';render();}
  if(e.target.id==='draft'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!composing&&e.keyCode!==229){e.preventDefault();void send();}
});
root.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='profile-name')profileDraft=el.value;
  if(el.id==='draft')updateDraft(el);
  if(el.id==='query'){
    query=el.value;
    const term=query;
    const setRows=()=>{
      const list=document.querySelector('#rows');
      if(list){list.innerHTML=localize(rows());document.querySelector('#row-count').textContent=visibleRows().length;}
    };
    messageMatches=new Set();
    setRows();
    clearTimeout(searchTimer);
    if(term.trim()) searchTimer=setTimeout(async()=>{
      try{
        const matches=await api('/api/search?q='+encodeURIComponent(term));
        if(term===query){messageMatches=new Set(matches);setRows();}
      }catch{}
    },130);
  }
  if(el.id==='account-query'){accountQuery=el.value;document.querySelector('#account-options').innerHTML=localize(accountOptions());}
  if(el.id==='account-page-query'){accountQuery=el.value;document.querySelector('#account-table').innerHTML=localize(accountTable());}
});
root.addEventListener('submit',async e=>{
  if(e.target.id==='instagram-ad-form'){
    e.preventDefault();
    const form=e.target;
    const values=Object.fromEntries(new FormData(form));
    const button=form.querySelector('button');
    button.disabled=true;
    try{
      if(values.image.size>4*1024*1024||!['image/jpeg','image/png'].includes(values.image.type))throw new Error('請選擇 4 MB 以內的 JPG 或 PNG');
      const encoded=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=reject;
        reader.readAsDataURL(values.image);
      });
      form.dataset.requestId??=crypto.randomUUID();
      const {ad}=await api('/api/instagram-ads',{...values,id:form.dataset.requestId,action:'create',standard:!!values.standard,image:encoded,budget:Math.round(Number(values.budget)*100),end:new Date(values.end).toISOString()});
      notice=ad.state==='paused'?'已在 Meta 建立暫停廣告':ad.error||'請檢查廣告紀錄';
      instagramAds=await api('/api/instagram-ads');
      render();
    }catch(error){
      notice=error.message||'無法讀取圖片';
      const status=root.querySelector('.ops header');
      let message=root.querySelector('.ops [role=status]');
      if(!message){message=document.createElement('p');message.setAttribute('role','status');status?.after(message);}
      message.textContent=notice;
    }finally{button.disabled=false;}
    return;
  }
  if(e.target.dataset.operations){
    e.preventDefault();
    const form=e.target, values=Object.fromEntries(new FormData(form));
    values.action=form.dataset.operations;
    values.day=operationsReport.day;
    values.effective=!!values.effective;
    values.remove=!!values.remove;
    for(const key of ['budget','spend'])if(values[key]!==undefined)values[key]=Math.round(Number(values[key])*100);
    if(values.results!==undefined)values.results=Number(values.results);
    const button=form.querySelector('button');
    button.disabled=true;
    try{
      await api('/api/operations',values);
      operationsReport=await api(operationsEndpoint());
      notice='已儲存營運資料';
      render();
    }catch(error){button.disabled=false;notice=error.message;render();}
    return;
  }
  if(e.target.id==='auth-form'){
    e.preventDefault();
    const form=e.target;
    const values=Object.fromEntries(new FormData(form));
    const button=form.querySelector('button');
    button.disabled=true;
    try{
      const url={login:'/api/login',setup:'/api/setup',accept:'/api/invitation/accept'}[form.dataset.view];
      storeSession(await api(url,values));
      authConfig.needsSetup=false;
      window.history.replaceState({},'', '/dashboard');
      authError='';
      page='inbox';
      notice='';
      await connect();
    }catch(error){
      authError=error.message;
      const status=document.querySelector('#auth-error');
      if(status){status.hidden=false;status.textContent=authError;}
      button.disabled=false;
    }
    return;
  }
  if(e.target.id==='profile-form'){
    e.preventDefault();
    if(profileSaving)return;
    const name=new FormData(e.target).get('name');
    profileSaving=true;
    profileStatus='';
    try{
      const result=await api('/api/profile',{name});
      data.user=result.user;
      if(profileDraft===name || profileDraft===null)profileDraft=null;
      profileStatus=tr('顯示名稱已儲存');
    }catch(error){profileStatus=error.message;}
    finally{profileSaving=false;}
    await refresh();
    return;
  }
  if(e.target.id==='invite-form'){
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.target));
    e.target.querySelector('button').disabled=true;
    try{inviteResult=await api('/api/invitations',values);notice='';}
    catch(error){inviteResult=null;notice=error.message;}
    render();
    return;
  }
  if(e.target.id!=='add-account-form')return;
  e.preventDefault();
  const fields=Object.fromEntries(new FormData(e.target));
  const button=e.target.querySelector('button[type="submit"]');
  button.disabled=true;
  try{
    const {account}=await api('/api/accounts',fields);
    accountQuery=account.handle;
    menu='';
    notice='';
  }catch(error){menu='';notice=error.message;}
  await refresh();
});
root.addEventListener('change',async e=>{
  const el=e.target;
  if(el.id==='ui-language'){setAppearance({language:el.value});render();return;}
  try{
    if(el.id==='large')await api('/api/settings',{large:el.value==='true'});
    else if(el.dataset.assignment){await api('/api/accounts/'+el.dataset.assignment+'/assignment',{assignee:el.value||null});notice='';}
    else if(el.id==='language')await api('/api/settings',{language:el.value});
    else return;
    await refresh();
  }catch(error){notice=error.message;await refresh();}
});
let uncertain;
async function send(){
  const el=document.querySelector('#draft');
  if(!el||!el.value.trim()||!canReply()||sending||composerVersion!==detail.version)return;
  const id=detail.id, key=composerKey(id), value=el.value, version=composerVersion;
  if(uncertain&&uncertain.key===key&&uncertain.text!==value){notice=tr('上一次發送結果待確認。請先恢復原文再確認同一筆請求。');render();return;}
  const requestId=uncertain?.key===key?uncertain.id:crypto.randomUUID();
  sending=true;
  notice='';
  el.readOnly=true;
  document.querySelector('#send').disabled=true;
  try{
    await flushDraft(key,id);
    const delivery=await api(endpoint(id,'send'),{text:value,version,requestId});
    if(delivery.status==='unknown')notice=tr('Instagram 發送結果待確認，請先到官方收件匣核對');
    uncertain=null;
    draftValues.delete(key);
    if(selection===id)composerVersion=undefined;
  }catch(error){
    if(!error.status||error.status>=500){uncertain={key,text:value,id:requestId};notice=tr('發送結果待確認。重新連線後可確認同一筆請求。');}
    else{uncertain=null;notice=error.message;}
  }finally{sending=false;await refresh(true);}
}
async function open(id){
  if(selection&&selection!==id)void flushDraft(composerKey(selection),selection).catch(()=>{});
  selection=id;mobileChat=true;showDetails=false;notice='';detail=null;history=[]; messageLimit=3; lastMessageCount=0;composerVersion=undefined;composing=false;
  await refresh(true);
}
root.addEventListener('click',async e=>{
  const button=e.target.closest('[data-act]');
  if(!button)return;
  const {act,value}=button.dataset;
  if(act==='auth-view'){authView=value;authError='';window.history.replaceState({},'',value==='accept'?'/invite':'/login');loginScreen();return;}
  if(act==='member-status'){
    const disabled=button.dataset.disable==='true';
    if(disabled && !window.confirm(tr('停用後將登出此子帳戶，並解除其社群帳號的分配。確定停用？')))return;
    button.disabled=true;
    try{await api('/api/members/'+value+'/status',{disabled});notice='';}
    catch(error){notice=error.message;}
    await refresh();return;
  }
  if(act==='theme'||act==='layout'){setAppearance({[act]:value});render();root.querySelector('[data-act="'+act+'"][data-value="'+value+'"]')?.focus();return;}
  if(act==='enable-local-translation'){
    if(localLoading||!localTranslation.supported)return;
    localLoading=true;
    const ready=localTranslation.enable(data.language);
    render();
    try{localError=!(await ready);}
    catch{localError=true;}
    finally{localLoading=false;}
    if(!localError||localEnabled){
      localEnabled=true;
      localStorage.setItem('veloce-local-translation','1');
      for(const [key,result] of localResults)if(['download','failed','unavailable'].includes(result.state))localResults.delete(key);
    }
    if(data)render();
    return;
  }
  if(act==='send'){void send();return;}
  if(act==='menu'){
    anchor=button.getBoundingClientRect();menu=menu===value?'':value;accountQuery='';render();
    if(menu==='accounts')document.querySelector('#account-query')?.focus();
    else if(menu)document.querySelector('#popover button')?.focus();
    return;
  }
  menu='';
  try{
    if(act==='login'||act==='switch'||act==='logout'){
      if(data&&selection)await flushDraft(composerKey(selection),selection).catch(()=>{});
      if(act==='logout'){await api('/api/logout',{});events?.abort();token=null;sessionStorage.removeItem('inbox-session');data=null;inviteResult=null;managedMembers=[];instagramChoices=[];profileDraft=null;profileStatus='';authView='login';page='inbox';if(authConfig.mode==='local')window.history.replaceState({},'', '/login');loginScreen();return;}
      selection=null;detail=null;history=[]; messageLimit=3; lastMessageCount=0;composerVersion=undefined;page='inbox';filter='全部';query='';accountFilter='';statusFilter='';mobileChat=false;notice='';
      await connect(value);return;
    }
    if(act==='account-assignment'){accountQuery=getAccount(detail.accountId).handle;page='accounts';}
    if(act==='instagram-start'){
      button.disabled=true;
      try{location.assign((await api('/api/instagram/start',{})).url);}
      catch(error){notice=error.message;render();}
      return;
    }
    if(act==='instagram-connect'){
      button.disabled=true;
      try{
        const result=await api('/api/instagram/connect',{id:value});
        instagramChoices=result.remaining;
        notice=tr('Instagram 帳號已連接');
        await refresh();
      }catch(error){notice=error.message;render();}
      return;
    }
    if(act==='nav'&&value==='instagramAds'){
      instagramAds=await api('/api/instagram-ads');
      page=value;notice='';render();return;
    }
    if(act.startsWith('ig-ad-')){
      const action=act.slice(6);
      const ad=instagramAds.ads.find(item=>item.id===value);
      if(!ad)return;
      if(action==='activate'&&!window.confirm('啟用「'+ad.name+'」？總預算 '+adNumber(ad.budget)+'，結束時間 '+new Date(ad.end).toLocaleString()+'。Meta 核准後可能開始花費。'))return;
      button.disabled=true;
      const result=await api('/api/instagram-ads',{action,id:value,confirm:action==='activate'});
      instagramAds.ads=instagramAds.ads.map(item=>item.id===value?result.ad:item);
      notice=result.ad.error||'';render();return;
    }
    if(act==='operations-export'){
      const response=await fetch('/api/operations/export?day='+encodeURIComponent(operationsReport.day),{headers:token?{Authorization:'Bearer '+token}:{}});
      if(!response.ok)throw new Error('無法匯出報表');
      const url=URL.createObjectURL(await response.blob());
      Object.assign(document.createElement('a'),{href:url,download:'veloce-'+operationsReport.day+'.xml'}).click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      return;
    }
    if(act==='nav'&&['ads','reports'].includes(value)){
      operationsReport=await api(operationsEndpoint());
      page=value;notice='';render();return;
    }
    if(act==='nav'){page=value;accountQuery='';notice='';if(value==='inbox')scheduleRead();if(value==='settings'&&authConfig.mode==='local'&&privileged()){await refresh();return;}}
    if(act==='open'){await open(value);return;}
    if(act==='filter'){
      const switchFolder=(filter==='已歸檔')!==(value==='已歸檔');
      filter=value;
      if(switchFolder){statusFilter='';mobileChat=false;await refresh();return;}
    }
    if(act==='status')statusFilter=value;
    if(act==='account')accountFilter=value;
    if(act==='back')mobileChat=false;
    if(act==='details')showDetails=!showDetails;
    if(act==='dismiss')notice='';
    if(act==='confirm'){composerVersion=detail.version;notice='';}
    if(act==='translation'){if(hiddenTranslations.has(value))hiddenTranslations.delete(value);else hiddenTranslations.add(value);}
    if(act==='history'){
      const tl=document.querySelector('#timeline');
      const previousHeight=tl?.scrollHeight||0;
      const previousTop=tl?.scrollTop||0;
      messageLimit=Math.min(120,messageLimit+12);
      await refresh();
      const updated=document.querySelector('#timeline');
      if(updated)updated.scrollTop=previousTop+updated.scrollHeight-previousHeight;
      return;

    }
    if(act==='acknowledge-send'){
      if(window.confirm(tr('請先確認官方收件匣是否已送出這則訊息。解除後不會自動重送。'))){
        await api(endpoint(detail.id,'acknowledge_send'),{version:detail.version});
        notice='';
        await refresh();
      }
      return;
    }
    if(['complete','reopen','retry','translate','simulate'].includes(act)){
      const c=detail;
      if(!c)return;
      const payload={version:c.version};
      if(act==='retry'||act==='translate')payload.messageId=value;
      if(act==='simulate'){payload.eventId=crypto.randomUUID();payload.phrase=value;if(value==='video')payload.type='video';}
      await api(endpoint(c.id,act),payload);
      if(act==='complete'||act==='reopen')mobileChat=false;
      if(!draftValues.get(composerKey(c.id))&&!c.draft)composerVersion=undefined;
      notice='';
      await refresh();return;
    }
    render();
  }catch(error){notice=error.message;await refresh();}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleRead();});
window.addEventListener('resize',()=>{if(menu)render();});
async function start(){
  try{
    authConfig=await api('/api/auth');
    if(authConfig.mode==='local')authView=({'/register':'setup','/invite':'accept'})[location.pathname]??'login';
    const autologin=authConfig.mode==='demo'&&employees.some(([id])=>id===deepLink)?deepLink:undefined;
    const instagramResult=new URL(location.href).searchParams.get('instagram');
    await connect(autologin);
    if(instagramResult){
      window.history.replaceState({},'', '/dashboard');
      if(!data||!privileged())return;
      page='accounts';
      if(instagramResult==='select'){
        try{instagramChoices=(await api('/api/instagram/accounts')).accounts;}
        catch(error){notice=error.message;}
      }else notice=tr(({expired:'Instagram 授權已逾時，請重新連接',cancelled:'Instagram 授權已取消',empty:'Meta 未回傳可連接的 Instagram 帳號',failed:'無法完成 Instagram 授權，請確認 Meta 設定'})[instagramResult]||'Instagram 授權已逾時，請重新連接');
      render();
    }
  }catch(error){authError=error.message;loginScreen();}
}
void start();

root.addEventListener('change',async e=>{
  if(e.target.id!=='operations-date'||!e.target.value)return;
  try{
    operationsDate=e.target.value;
    operationsReport=await api(operationsEndpoint());
    notice='';
  }catch(error){notice=error.message;}
  render();
});
root.addEventListener('change',e=>{
  if(e.target.name!=='conversation'||e.target.form?.dataset.operations!=='label')return;
  const form=e.target.form;
  const label=operationsReport?.labels[e.target.value];
  form.elements.source.value=label?.source||'';
  form.elements.campaign.value=label?.campaign||'';
  form.elements.effective.checked=!!label?.effective;
});
