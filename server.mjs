import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { isReportDay, operations, reportDay, reportWorkbook, updateOperations } from './operations.mjs';
import { instagramId, instagramHandle, openInstagramToken, sealInstagramToken, unifiedInstagram } from './instagram-onboarding.mjs';
import { metaInstagramAds, validateInstagramAd } from './instagram-ads.mjs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connectors, googleServiceAccountToken, googleTranslation, offlineTranslation } from './integrations.mjs';

const liveTranslation = process.env.TRANSLATION_APPROVED === '1'
  && !!process.env.GOOGLE_CLOUD_PROJECT
  && !!(process.env.GOOGLE_TRANSLATION_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_TRANSLATION_ACCESS_TOKEN);
const translationProvider = liveTranslation
  ? googleTranslation({
    approved: true,
    project: process.env.GOOGLE_CLOUD_PROJECT,
    token: process.env.GOOGLE_TRANSLATION_SERVICE_ACCOUNT_JSON
      ? googleServiceAccountToken(process.env.GOOGLE_TRANSLATION_SERVICE_ACCOUNT_JSON)
      : async () => process.env.GOOGLE_TRANSLATION_ACCESS_TOKEN,
  })
  : offlineTranslation;
import { seed, staff as demoStaff, platforms, phrases } from './seed.mjs';
import { accountAuth, publicMember } from './auth.mjs';
import { newWorkspace, openNeonWorkspace } from './workspace-store.mjs';

const directory = process.env.VELOCE_DATA_DIR
  ?pathToFileURL(resolve(process.env.VELOCE_DATA_DIR)+sep)
  :new URL('./.local/', import.meta.url);
const localAuth=process.env.AUTH_MODE==='local';
const renderHosted=process.env.RENDER==='true';
const databaseUrl=process.env.DATABASE_URL;
if(renderHosted && (!localAuth || !databaseUrl || !process.env.RENDER_EXTERNAL_URL))throw new Error('Render 需要工作區模式、DATABASE_URL 及公開 HTTPS 網址');
if(databaseUrl && !localAuth)throw new Error('Neon 儲存僅適用於工作區模式');
if(localAuth && process.env.DEMO_CONTAINER==='1')throw new Error('本機登入模式僅供本機使用');
const stateFile = new URL(process.env.DEMO_TEST === '1' ? (localAuth?'workspace-test.json':'test.json') : (localAuth?'workspace.json':'demo.json'), directory);
const port = Number(renderHosted?(process.env.PORT||10000):process.env.DEMO_PORT || (localAuth?4174:4173));
const localOrigin = 'http://127.0.0.1:'+port;
const siteUrl=process.env.SITE_ORIGIN || (renderHosted?process.env.RENDER_EXTERNAL_URL:null);
const siteOrigin=siteUrl?new URL(siteUrl):null;
if(siteOrigin && (!localAuth || siteOrigin.protocol!=='https:' || siteOrigin.href!==siteOrigin.origin+'/'))throw new Error('SITE_ORIGIN 必須是 HTTPS 網站來源');
const origin=siteOrigin?.origin??localOrigin;
const behindProxy=process.env.VELOCE_PROXY_CONTAINER==='1';
if(behindProxy && !siteOrigin)throw new Error('反向代理容器需要 SITE_ORIGIN');
const bind = process.env.DEMO_CONTAINER === '1' || behindProxy || renderHosted ? '0.0.0.0' : '127.0.0.1';
const windowsSetup=new URL('./dist/Veloce-Setup.exe',import.meta.url);
const windowsDownload=URL.parse(process.env.VELOCE_WINDOWS_DOWNLOAD_URL||'');
let workspaceStore;
let db;
if(databaseUrl){
  try{workspaceStore=await openNeonWorkspace(databaseUrl,newWorkspace());}
  catch{throw new Error('無法載入 Neon 工作區，請檢查資料庫連線與權限');}
  db=workspaceStore.data;
}else{
  mkdirSync(directory,{recursive:true});
  try{db=JSON.parse(readFileSync(stateFile,'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;db=localAuth?newWorkspace():seed();}
}
const staff=localAuth?db.members:demoStaff;
const setupKey=process.env.SITE_SETUP_KEY_FILE
  ?readFileSync(process.env.SITE_SETUP_KEY_FILE,'utf8').trim()
  :process.env.SITE_SETUP_KEY;
if(siteOrigin && staff.length===0 && (setupKey?.length??0)<24)throw new Error('首次部署須設定至少 24 字元的 SITE_SETUP_KEY');
const setupDigest=value=>createHash('sha256').update(typeof value==='string'?value:'').digest();
const auth=localAuth?accountAuth(db):null;
const sessions = new Map();
const watchers = new Set();
const ttl = 8*60*60*1000;
const privileged = user => user.role==='主帳戶';
const findAccount = id => db.accounts.find(account=>account.id===id);
const visible = account => localAuth ? account.mode!=='ready' : !account.sampleOnly || db.large;
const authorized = (user,account) => account && visible(account) && (privileged(user) || account.assignee===user.id);
const initialAssignments=['lin','chen','chen','wu','lin',null];
for(const account of db.accounts){
  if(Object.hasOwn(account,'assignee')) continue;
  account.assignee=initialAssignments[Number(account.id)-1]??null;
  account.sampleOnly=Number(account.id)>6;
  for(const c of db.conversations.filter(item=>item.accountId===account.id)){
    c.owner=account.assignee;
    if(c.state!=='done') c.state=c.owner?'active':'new';
    c.version++;
  }
}
const sessionToken = req => req.headers.authorization?.match(/^Bearer ([\w-]+)$/)?.[1];
const current = req => {
  const token=sessionToken(req);
  const session=sessions.get(token);
  if(!session || session.expires<Date.now() || session.user.disabled){sessions.delete(token);return null;}
  return session.user;
};
let storageFault=false;
let stateQueue=Promise.resolve();
function withState(task){
  if(!workspaceStore&&!igEnabled&&!metaAds)return task();
  const pending=stateQueue.then(task);
  stateQueue=pending.catch(()=>{});
  return pending;
}
async function persist(){
  if(workspaceStore){
    try{await workspaceStore.save(db);return;}
    catch{
      storageFault=true;
      for(const watcher of watchers)watcher.res.end();
      throw Object.assign(new Error('工作區資料庫暫時無法儲存'),{status:503});
    }
  }
  const temp=new URL(stateFile.href+'.tmp');
  writeFileSync(temp,JSON.stringify(db),{mode:0o600});
  renameSync(temp,stateFile);
}
function notify(ids, previousAssignee){
  for(const watcher of watchers) if(!ids || watcher.user.id===previousAssignee || ids.some(id=>authorized(watcher.user,findAccount(id)))) watcher.res.write('data: update\n\n');
}
async function commit(ids,previousAssignee){await persist();notify(ids,previousAssignee);}
function requireRule(ok,status,message){if(!ok)throw Object.assign(new Error(message),{status});}
const accountFor = c => findAccount(c.accountId);
const keyFor = (user,c) => [user.id,c.accountId,c.id].join('/');
function block(c){
  const account=accountFor(c);
  if(account.mode==='expired')return '帳號授權已失效';
  if(account.mode!=='receive')return c.blocked;
  if(!igCanSend(account))return 'Instagram 目前僅接收訊息，請在官方收件匣回覆';
  if(c.awaitingInstagramSend)return 'Instagram 發送結果待確認，請先到官方收件匣核對';
  const incoming=c.messages.reduce((latest,message)=>message.direction==='in'?Math.max(latest,message.at):latest,0);
  return Date.now()-incoming>=24*60*60*1000?'已超過 24 小時回覆期限，請等對方傳送新訊息':null;
}
const conversationFor = (user,id) => {
  const c=db.conversations.find(item=>item.id===id);
  requireRule(c && authorized(user,accountFor(c)),404,'找不到對話');
  return c;
};
const json = (res,data,status=200) => {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
};
function signIn(res,user){
  const token=randomUUID();
  sessions.set(token,{user,expires:Date.now()+ttl});
  for(const [key,session] of sessions) if(session.expires<Date.now()) sessions.delete(key);
  return json(res,{user:publicMember(user),token});
}
function revokeSessions(user){
  const tokens=new Set();
  for(const [token,session] of sessions)if(session.user.id===user.id){tokens.add(token);sessions.delete(token);}
  for(const watcher of watchers)if(tokens.has(watcher.token))watcher.res.end();
}
async function body(req,limit=32768){
  let input='';
  req.setEncoding('utf8');
  for await (const chunk of req) {input+=chunk;requireRule(input.length<=limit,413,'內容過長');}
  try {return JSON.parse(input||'{}');} catch {requireRule(false,400,'無法讀取資料');}
}
function audit(user,c,action){
  db.audit.push({at:Date.now(),by:user.id,conversationId:c.id,accountId:c.accountId,action});
}
const translationJobs=new Set();
const eligible=(m,lang)=>m.text && /\p{L}/u.test(m.text) && !/^https?:\/\/\S+$/i.test(m.text.trim()) && !(lang==='zh-Hant' && /\p{Script=Han}/u.test(m.text));
function queueLiveTranslation(c,m){
  if(!liveTranslation || !m.text || !/\p{L}/u.test(m.text) || /^https?:\/\/\S+$/i.test(m.text.trim()))return;
  m.language=db.language;
  m.translationState='pending';
  setImmediate(()=>void translate(c,m));
}
async function translate(c,m,lang=m.language||db.language){
  const key=[c.id,m.id].join('/');
  if(translationJobs.has(key) || !m.text || m.language===lang && m.translation) return;
  if(accountFor(c).mode==='receive' ? !liveTranslation : !eligible(m,lang)) return;
  translationJobs.add(key);
  try {
    const ready=await withState(async()=>{
      if(storageFault)return false;
      m.language=lang;
      if(m.translationState!=='pending'){m.translationState='pending';await commit([c.accountId]);}
      return true;
    });
    if(!ready)return;
    const result=await translationProvider.translate(m.text,lang).catch(()=>null);
    await withState(async()=>{
      if(storageFault)return;
      m.translation=result===m.text?null:result;
      m.translationState=result===null?'failed':'ready';
      await commit([c.accountId]);
    });
  }catch{
    if(!storageFault)console.error('翻譯狀態無法儲存');
  }finally{translationJobs.delete(key);}
}
const assets={'/':['index.html','text/html'],'/i18n.js':['i18n.js','text/javascript'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']};
assets['/local-translation.mjs']=['local-translation.mjs','text/javascript'];
const websiteAssets={'/':['site.html','text/html'],'/site.css':['site.css','text/css'],'/register':['index.html','text/html'],'/login':['index.html','text/html'],'/invite':['index.html','text/html'],'/dashboard':['index.html','text/html']};

const instagramWebhookPath='/webhooks/instagram';
const igAccount=process.env.IG_WEBHOOK_ACCOUNT_ID;
const igUsername=process.env.IG_WEBHOOK_USERNAME;
const igVerify=process.env.IG_WEBHOOK_VERIFY_TOKEN;
const igSecret=process.env.IG_WEBHOOK_APP_SECRET;
const igEnabled=localAuth&&igVerify?.length>=24&&!!igSecret;
const legacyInstagram=instagramId(igAccount)&&instagramHandle(igUsername?.replace(/^@/,''));
const igSendToken=process.env.IG_SEND_ACCESS_TOKEN?.trim();
const igTokenKey=/^[a-f0-9]{64}$/i.test(process.env.IG_TOKEN_ENCRYPTION_KEY||'')?Buffer.from(process.env.IG_TOKEN_ENCRYPTION_KEY,'hex'):null;
const igAppId=process.env.IG_META_APP_ID, igConfigId=process.env.IG_META_CONFIG_ID;
const igCallback='/oauth/instagram/callback';
const igOnboarding=igEnabled&&siteOrigin&&igTokenKey&&instagramId(igAppId)&&instagramId(igConfigId)
  ?unifiedInstagram({appId:igAppId,secret:igSecret,configId:igConfigId,redirect:origin+igCallback})
  :null;
const igPending=new Map();
const igCredential=id=>db.instagramCredentials?.[id];
const instagramToken=account=>{
  if(!igEnabled||account.mode!=='receive'||account.platform!=='Instagram')return null;
  const auth=igCredential(account.providerId);
  if(auth&&igTokenKey&&(!auth.expiresAt||auth.expiresAt>Date.now())){
    return openInstagramToken(auth.sealed,igTokenKey,account.providerId);
  }
  return legacyInstagram&&account.providerId===igAccount?igSendToken:null;
};
const igCanSend=account=>!!instagramToken(account);
const metaAdsToken=localAuth&&process.env.META_ADS_ACCESS_TOKEN?.trim();
const metaAds=metaAdsToken?metaInstagramAds(metaAdsToken):null;
const nextId=items=>String(items.reduce((max,item)=>Math.max(max,Number(item.id)),0)+1);

function findInstagram(id){
  return db.accounts.find(item=>item.platform==='Instagram'&&item.providerId===id);
}
function addInstagram(id,username,user){
  const account={id:nextId(db.accounts),platform:'Instagram',providerId:id,handle:'@'+username,alias:'',mode:'receive',assignee:user.id,sampleOnly:false};
  db.accounts.push(account);
  return account;
}
function pendingInstagram(req){
  const flow=igPending.get(sessionToken(req));
  return flow?.expires>Date.now()?flow:null;
}
async function instagramCallback(req,res,url){
  const finish=result=>{
    res.writeHead(303,{Location:'/dashboard?instagram='+result,'Cache-Control':'no-store'});
    return res.end();
  };
  const state=url.searchParams.get('state');
  const match=state&&[...igPending].find(([,flow])=>flow.state===state&&flow.expires>Date.now());
  if(!igOnboarding||!match)return finish('expired');
  const [sessionId,flow]=match;
  delete flow.state;
  const session=sessions.get(sessionId);
  if(!session||session.expires<Date.now()||session.user.disabled||!privileged(session.user))return finish('expired');
  const code=url.searchParams.get('code');
  if(url.searchParams.has('error')||!code||code.length>4096)return finish('cancelled');
  try{
    const authorization=await igOnboarding.authorize(code);
    if(igPending.get(sessionId)!==flow)return finish('expired');
    Object.assign(flow,authorization);
    return finish(authorization.accounts.length?'select':'empty');
  }catch{return finish('failed');}
}

async function sendInstagram(user,c,account,{text},draftKey,requestKey){
  const token=instagramToken(account);
  requireRule(token&&instagramId(c.providerParticipant),409,'Instagram 回覆設定尚未完成');
  requireRule([...text].length<=1000,400,'Instagram 回覆最多 1000 個字元');
  const m={id:randomUUID(),direction:'out',text,by:user.id,at:Date.now(),accountId:account.id,status:'unknown'};
  const action={messageId:m.id,status:'unknown'};
  db.requests[requestKey]=action;
  c.awaitingInstagramSend=m.id;
  c.messages.push(m);
  c.version++;
  await persist();
  const delivery=await connectors.InstagramUnified.sendText({
    account:account.providerId,version:'v27.0',token,recipient:c.providerParticipant,text,
  });
  if(delivery.state==='failed'){
    c.messages.pop();
    delete c.awaitingInstagramSend;
    db.requests[requestKey]={status:'failed'};
    await commit([c.accountId]);
    requireRule(false,409,'Instagram 拒絕發送，請確認存取權杖及訊息權限');
  }
  if(delivery.state==='accepted'){
    m.status='accepted';
    m.providerMessageId=delivery.id;
    action.status='accepted';
    delete c.awaitingInstagramSend;
  }
  c.at=Math.max(c.at,m.at);
  if(m.status==='accepted')queueLiveTranslation(c,m);
  db.drafts[draftKey]='';
  audit(user,c,'send');
  await commit([c.accountId]);
  return action;
}

async function receiveInstagram(req,res,url){
  requireRule(igEnabled,503,'Instagram Webhook 尚未啟用');
  if(req.method==='GET'){
    const token=url.searchParams.get('hub.verify_token');
    const challenge=url.searchParams.get('hub.challenge');
    requireRule(url.searchParams.get('hub.mode')==='subscribe'&&/^\d{1,64}$/.test(challenge||'')&&timingSafeEqual(setupDigest(token),setupDigest(igVerify)),403,'Webhook 驗證失敗');
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    return res.end(challenge);
  }
  requireRule(req.method==='POST',405,'不支援此操作');
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    requireRule(size<=1024*1024,413,'內容過長');
    chunks.push(chunk);
  }
  const raw=Buffer.concat(chunks);
  requireRule(connectors.Instagram.verify(raw,req.headers['x-hub-signature-256'],igSecret),403,'Webhook 簽章無效');
  let payload;
  try{payload=JSON.parse(raw.toString('utf8'));}
  catch{requireRule(false,400,'無法讀取資料');}
  const events=connectors.Instagram.parse(payload).filter(event=>instagramId(event.account)&&event.direction==='in'&&event.participant!==event.account);
  if(!events.length)return json(res,{ok:true});
  return withState(async()=>{
    requireRule(!storageFault,503,'工作區資料庫暫時無法儲存');
    const primary=staff.find(person=>privileged(person)&&!person.disabled);
    requireRule(primary,503,'請先建立主帳戶');
    const changed=new Set();
    for(const event of events){
      const id=event.account;
      const legacy=legacyInstagram&&id===igAccount;
      if(!legacy&&!igCredential(id))continue;
      const key='instagram/'+id+'/'+event.id;
      if(db.events[key])continue;
      const account=findInstagram(id)||(legacy?addInstagram(id,igUsername.replace(/^@/,''),primary):null);
      if(!account)continue;
      const at=Number.isFinite(event.time)&&event.time>0&&event.time<=Date.now()+60000?event.time:Date.now();
      let c=db.conversations.find(item=>item.accountId===account.id&&item.providerParticipant===event.participant);
      if(!c){
        c={id:nextId(db.conversations),accountId:account.id,providerParticipant:event.participant,name:'Instagram '+event.participant,owner:account.assignee,state:account.assignee?'active':'new',version:0,at,messages:[]};
        db.conversations.push(c);
      }
      const media={image:'圖片',video:'影片',audio:'語音',file:'附件',share:'分享內容'};
      const message={id:randomUUID(),direction:'in',at,...(event.text?{text:event.text}:{type:Object.hasOwn(media,event.types[0])?media[event.types[0]]:'非文字訊息'})};
      c.messages.push(message);
      queueLiveTranslation(c,message);
      c.at=Math.max(c.at,at);
      c.version++;
      if(c.state==='done')c.state=c.owner?'active':'new';
      db.events[key]=message.id;
      changed.add(account.id);
    }
    if(changed.size)await commit([...changed]);
    return json(res,{ok:true});
  });
}

async function dispatch(req,res){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'");
  try{
    const url=new URL(req.url,origin);
    const path=url.pathname;
    if(path==='/healthz' && req.method==='GET')return json(res,{status:storageFault?'unavailable':'ok'},storageFault?503:200);
    if(siteOrigin)requireRule(req.headers.host===siteOrigin.host,421,'網站來源不符');
    if(path===instagramWebhookPath)return await receiveInstagram(req,res,url);
    if(path===igCallback&&req.method==='GET')return await instagramCallback(req,res,url);
    if(path.startsWith('/api/'))requireRule(!storageFault,503,'工作區資料庫暫時無法儲存');
    const asset=(localAuth?Object.getOwnPropertyDescriptor(websiteAssets,path)?.value:null) || Object.getOwnPropertyDescriptor(assets,path)?.value;
    if(asset && req.method==='GET'){
      const [file,mime]=asset;
      res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});
      if(file==='site.html'&&windowsDownload?.protocol!=='https:'&&!existsSync(windowsSetup)){
        return res.end(readFileSync(new URL('./public/'+file,import.meta.url),'utf8')
          .replace(/<a class="download"[^>]*>[^<]*<\/a>/,''));
      }
      return res.end(readFileSync(new URL('./public/'+file,import.meta.url)));
    }
    if(localAuth && ['/downloads/Veloce-Setup.exe','/downloads/Veloce-Desktop.exe'].includes(path) && req.method==='GET'){
      if(windowsDownload?.protocol==='https:'){
        res.writeHead(302,{Location:windowsDownload.href});
        return res.end();
      }
      requireRule(existsSync(windowsSetup),404,'桌面版安裝檔尚未發佈');
      const file=createReadStream(windowsSetup);
      res.writeHead(200,{
        'Content-Type':'application/octet-stream','Content-Length':statSync(windowsSetup).size,
        'Content-Disposition':'attachment; filename="Veloce-Setup.exe"',
      });
      res.on('close',()=>file.destroy());
      file.on('error',()=>res.destroy());
      return file.pipe(res);
    }
    if(req.method==='POST') requireRule(req.headers.origin===origin,403,'來源驗證失敗');
    if(path==='/api/auth' && req.method==='GET'){
      return json(res,{mode:localAuth?'local':'demo',needsSetup:localAuth&&staff.length===0,...(siteOrigin?{setupKeyRequired:true}:{})});
    }
    if(path==='/api/login' && req.method==='POST'){
      const values=await body(req);
      const user=localAuth?await auth.login(values):staff.find(item=>item.id===values.id);
      requireRule(user,400,'請選擇展示員工');
      return signIn(res,user);
    }
    if(localAuth && (path==='/api/setup'||path==='/api/invitation/accept') && req.method==='POST'){
      const values=await body(req);
      if(path==='/api/setup' && siteOrigin && staff.length===0)requireRule(timingSafeEqual(setupDigest(values.setupKey),setupDigest(setupKey)),403,'工作區啟用碼無效');
      const member=await (path==='/api/setup'?auth.setup(values):auth.accept(values));
      await commit();
      return signIn(res,member);
    }
    const user=current(req);
    requireRule(user,401,'請選擇展示員工');
    if(path.startsWith('/api/instagram/')){
      requireRule(privileged(user),403,'只有主帳戶可以連接 Instagram');
      requireRule(igOnboarding,503,'尚未設定 Instagram 官方授權');
      const sessionId=sessionToken(req);
      if(path==='/api/instagram/start'&&req.method==='POST'){
        for(const [id,flow] of igPending)if(flow.expires<=Date.now()||!sessions.has(id))igPending.delete(id);
        const state=randomUUID();
        igPending.set(sessionId,{state,expires:Date.now()+10*60*1000});
        return json(res,{url:igOnboarding.authorizationUrl(state)});
      }
      const flow=pendingInstagram(req);
      requireRule(flow?.accounts,409,'Instagram 授權已逾時，請重新連接');
      if(path==='/api/instagram/accounts'&&req.method==='GET')return json(res,{accounts:flow.accounts});
      if(path==='/api/instagram/connect'&&req.method==='POST'){
        const {id}=await body(req);
        const selected=flow.accounts.find(account=>account.id===id);
        requireRule(selected,400,'請選擇 Meta 已授權的帳號');
        try{await igOnboarding.subscribe(id,flow.token);}
        catch{requireRule(false,502,'Meta 無法訂閱此帳號的私訊，請確認訊息權限');}
        const account=findInstagram(id)||addInstagram(id,selected.username,user);
        account.handle='@'+selected.username;
        db.instagramCredentials??={};
        db.instagramCredentials[id]={sealed:sealInstagramToken(flow.token,igTokenKey,id),expiresAt:flow.expiresAt};
        await commit([account.id]);
        flow.accounts=flow.accounts.filter(account=>account.id!==id);
        return json(res,{account,remaining:flow.accounts});
      }
      requireRule(false,404,'找不到此功能');
    }
    if(path==='/api/logout' && req.method==='POST'){
      const token=sessionToken(req);
      sessions.delete(token);
      igPending.delete(token);
      for(const watcher of watchers) if(watcher.token===token) watcher.res.end();
      return json(res,{});
    }
    if(localAuth && path==='/api/profile' && req.method==='POST'){
      const {name:input}=await body(req);
      const name=typeof input==='string'?input.trim():'';
      requireRule(name && name.length<=64 && !/[\u0000-\u001f\u007f]/.test(name),400,'顯示名稱須為 1 至 64 個字元');
      if(name!==user.name){
        user.name=name;
        await commit();
      }
      return json(res,{user:publicMember(user)});
    }
    if(localAuth && path==='/api/members' && req.method==='GET'){
      requireRule(privileged(user),403,'只有主帳戶可以管理子帳戶');
      return json(res,{members:staff.map(member=>publicMember(member,true))});
    }
    if(localAuth && path==='/api/invitations' && req.method==='POST'){
      requireRule(privileged(user),403,'只有主帳戶可以管理子帳戶');
      const {email}=await body(req);
      const invite=auth.invite(email);
      await persist();
      return json(res,invite,201);
    }
    const memberStatus=path.match(/^\/api\/members\/([\w-]+)\/status$/);
    if(localAuth && memberStatus && req.method==='POST'){
      requireRule(privileged(user),403,'只有主帳戶可以管理子帳戶');
      const {disabled}=await body(req);
      const member=staff.find(person=>person.id===memberStatus[1] && person.role==='子帳戶');
      requireRule(member && typeof disabled==='boolean',400,'請選擇有效的子帳戶');
      member.disabled=disabled;
      if(disabled){
        for(const account of db.accounts.filter(a=>a.assignee===member.id)){
          account.assignee=null;
          for(const c of db.conversations.filter(item=>item.accountId===account.id)){
            c.owner=null;
            if(c.state!=='done') c.state='new';
            c.version++;
            audit(user,c,'account-assignment');
          }
        }
        revokeSessions(member);
      }
      await commit();
      return json(res,{member:publicMember(member,true)});
    }
    if(path==='/api/events' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
      res.write('data: connected\n\n');
      const watcher={user,res,token:sessionToken(req)};
      watchers.add(watcher);
      const timer=setInterval(()=>current(req)?res.write(': heartbeat\n\n'):res.end(),15000);
      res.on('close',()=>{clearInterval(timer);watchers.delete(watcher);});
      return;
    }
    if(path==='/api/search' && req.method==='GET'){
      const term=url.searchParams.get('q')?.trim().toLocaleLowerCase().slice(0,120);
      const matches=term?db.conversations.filter(c=>authorized(user,accountFor(c)) && c.messages.some(m=>[m.text,m.translation,m.type].some(value=>value?.toLocaleLowerCase().includes(term)))).map(c=>c.id):[];
      return json(res,matches);
    }
    if(path==='/api/instagram-ads'){
      requireRule(privileged(user),403,'只有主帳戶可以管理 Instagram 廣告');
      const ads=db.instagramAds??=[];
      if(req.method==='GET'){
        const accounts=db.accounts.filter(a=>a.platform==='Instagram'&&igCanSend(a)).map(({id,handle})=>({id,handle}));
        return json(res,{configured:!!metaAds,accounts,ads:ads.slice(-100).reverse()});
      }
      requireRule(req.method==='POST',405,'不支援此操作');
      requireRule(metaAds,503,'尚未設定 Meta 廣告授權');
      const values=await body(req,5700000);
      if(values.action==='create'){
        requireRule(typeof values.id==='string'&&/^[a-f0-9-]{36}$/.test(values.id),400,'缺少廣告請求識別碼');
        const existing=ads.find(ad=>ad.id===values.id);
        if(existing)return json(res,{ad:existing});
        const input=validateInstagramAd(values);
        const account=findAccount(values.instagram);
        requireRule(input&&account?.platform==='Instagram'&&igCanSend(account),400,'請檢查廣告資料及 Instagram 收發權限');
        await metaAds.verify(input,account.providerId);
        const ad={id:values.id,name:input.name,handle:account.handle,instagram:account.id,adAccount:input.account,budget:input.budget,
          end:input.end,countries:input.countries,by:user.id,at:Date.now(),state:'creating',ids:{}};
        ads.push(ad);
        await persist();
        try{
          await metaAds.createPaused(input,account.providerId,account.handle,async (kind,id)=>{
            ad.ids[kind]=id;
            await persist();
          });
          ad.state='paused';
        }catch(error){
          ad.state=error.status===422?'rejected':'unknown';
          ad.error=error.status===422?error.message:'建立結果待確認，請到 Meta 廣告管理員核對';
        }
        await persist();
        return json(res,{ad});
      }
      const ad=ads.find(item=>item.id===values.id);
      requireRule(ad,404,'找不到廣告');
      if(values.action==='status'){
        requireRule(ad.ids.ad,409,'此廣告尚無 Meta 編號');
        const status=await metaAds.status(ad.ids);
        ad.metaStatus=status.effective_status||status.status||'UNKNOWN';
      }else if(values.action==='activate'||values.action==='pause'){
        const activate=values.action==='activate';
        if(activate){
          requireRule(values.confirm===true&&ad.state==='paused'&&ad.ids.ad&&Date.parse(ad.end)>Date.now(),409,'請確認暫停中的廣告及投放期限');
          const instagram=findAccount(ad.instagram);
          requireRule(instagram&&igCanSend(instagram),409,'請先恢復此 Instagram 帳號的私訊回覆權限');
          await metaAds.verifyActivation(ad);
        }
        requireRule(ad.ids.campaign,409,'此廣告沒有已確認的行銷活動');
        ad.state=activate?'activating':'pausing';
        await persist();
        try{
          if(activate){
            await metaAds.setStatus(ad.ids.ad,'ACTIVE');
            await metaAds.setStatus(ad.ids.adset,'ACTIVE');
          }
          await metaAds.setStatus(ad.ids.campaign,activate?'ACTIVE':'PAUSED');
          ad.state=activate?'submitted':'paused';
          delete ad.error;
          delete ad.metaStatus;
        }catch(error){
          ad.state='unknown';
          ad.error=error.status===422?error.message:'狀態待確認，請到 Meta 廣告管理員核對';
        }
      }else requireRule(false,400,'不支援此操作');
      await persist();
      return json(res,{ad});
    }
    if(['/api/operations','/api/operations/export'].includes(path)){
      requireRule(privileged(user),403,'只有主帳戶可以管理營運資料');
      if(req.method==='POST'&&path==='/api/operations'){
        updateOperations(db,await body(req),user,a=>authorized(user,a),requireRule,randomUUID());
        await persist();
        return json(res,{ok:true});
      }
      requireRule(req.method==='GET',405,'不支援此操作');
      const day=url.searchParams.get('day')??reportDay(Date.now());
      requireRule(isReportDay(day),400,'日期格式有誤');
      const report=operations(db,a=>authorized(user,a)&&(!localAuth||a.mode==='receive'),day);
      if(path==='/api/operations')return json(res,{...report,employeeAudit:db.audit.slice(-50).reverse()});
      res.writeHead(200,{'Content-Type':'application/vnd.ms-excel; charset=utf-8','Content-Disposition':'attachment; filename="veloce-'+day+'.xml"','Cache-Control':'no-store'});
      return res.end(reportWorkbook(report,Object.fromEntries(staff.map(person=>[person.id,person.name]))));
    }
    if(path==='/api/state' && req.method==='GET'){
      const accounts=db.accounts.filter(a=>authorized(user,a)).map(a=>igCanSend(a)?{...a,canSend:true}:a);
      const conversations=db.conversations.filter(c=>authorized(user,accountFor(c))).sort((a,b)=>b.at-a.at).map(c=>{
        const {messages,...summary}=c;
        const seen=db.read[user.id]?.[c.id]||0;
        return {...summary,unread:messages.slice(seen).filter(m=>m.direction==='in').length,last:messages.at(-1),blocked:block(c)};
      });
      return json(res,{user:publicMember(user),staff:staff.map(person=>({...publicMember(person),disabled:!!person.disabled})),accounts,conversations,platforms,large:db.large,language:db.language,liveTranslation,instagramOnboarding:!!igOnboarding});
    }
    if(path==='/api/accounts' && req.method==='POST'){
      requireRule(!localAuth,403,'展示帳號僅供展示模式使用');
      const {platform,handle,alias}=await body(req);
      requireRule(Object.hasOwn(platforms,platform) && typeof handle==='string' && handle.trim() && handle.length<=80 && typeof alias==='string' && alias.length<=80,400,'請輸入有效的社群帳號');
      requireRule(!db.accounts.some(a=>a.platform===platform && a.handle.replace(/^@/,'').toLowerCase()===handle.trim().replace(/^@/,'').toLowerCase()),409,'此社群帳號已加入工作區');
      const id=String(Math.max(0,...db.accounts.map(a=>Number(a.id)))+1);
      const account={id,platform,handle:handle.trim(),alias:alias.trim(),mode:'ready',assignee:user.id,addedBy:user.id,sampleOnly:false};
      db.accounts.push(account);
      const conversationId=String(Math.max(0,...db.conversations.map(c=>Number(c.id)))+1);
      const at=Date.now();
      db.conversations.push({id:conversationId,accountId:id,name:'Alex Morgan',color:'blue',owner:user.id,state:'active',version:1,at,messages:[{id:randomUUID(),direction:'in',at,text:'你好！我想了解你們提供的服務。'}]});
      await commit([id]);
      return json(res,{account},201);
    }
    const assignment=path.match(/^\/api\/accounts\/(\d+)\/assignment$/);
    if(assignment && req.method==='POST'){
      requireRule(privileged(user),403,'只有主帳戶可以分配社群帳號');
      const {assignee}=await body(req);
      const account=findAccount(assignment[1]);
      requireRule(account && visible(account),404,'找不到社群帳號');
      requireRule(assignee===null || staff.some(person=>person.id===assignee&&!person.disabled),400,'請選擇有效的承接人');
      const previous=account.assignee;
      if(previous===assignee)return json(res,{account});
      account.assignee=assignee;
      for(const c of db.conversations.filter(item=>item.accountId===account.id)){
        c.owner=assignee;
        if(c.state!=='done') c.state=assignee?'active':'new';
        c.version++;
        audit(user,c,'account-assignment');
      }
      await commit([account.id],previous);
      return json(res,{account});
    }
    if(path==='/api/settings' && req.method==='POST'){
      const data=await body(req);
      if(data.language!==undefined){
        requireRule(privileged(user) && ['zh-Hant','zh-Hans','en'].includes(data.language),403,'無權變更翻譯語言');
        db.language=data.language;
      }
      if(typeof data.large==='boolean'){
        requireRule(privileged(user),403,'只有主帳戶可以變更展示情境');
        db.large=data.large;
      }
      await commit();
      return json(res,{});
    }
    const match=path.match(/^\/api\/conversations\/(\d+)(?:\/(\w+))?$/);
    requireRule(match,404,'找不到此功能');
    const [,id,action]=match;
    if(req.method==='GET' && action==='export'){
      const c=conversationFor(user,id);
      const account=accountFor(c);
      const lines=[c.name+' · '+account.platform+' · '+account.handle,''];
      for(const message of c.messages){
        const author=message.direction==='out'?staff.find(person=>person.id===message.by)?.name||'員工':c.name;
        lines.push('['+new Date(message.at).toISOString()+'] '+author,message.text??'['+(message.type||'附件')+']');
        if(message.translation)lines.push('譯文 ('+(message.language||'zh-Hant')+') '+message.translation);
        lines.push('');
      }
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="conversation-'+c.id+'.txt"','Cache-Control':'no-store'});
      return res.end('\uFEFF'+lines.join('\r\n'));
    }
    if(req.method==='GET' && !action){
      const c=conversationFor(user,id);
      const end=Math.max(0,Math.min(c.messages.length,Number(url.searchParams.get('before')??c.messages.length)||0));
      const limit=url.searchParams.has('before')?12:Math.max(3,Math.min(120,Number(url.searchParams.get('limit'))||3));
      const start=Math.max(0,end-limit);
      return json(res,{...c,messages:c.messages.slice(start,end),before:start,blocked:block(c),draft:db.drafts[keyFor(user,c)]||'',history:db.audit.filter(event=>event.conversationId===id).slice(-15)});
    }
    requireRule(req.method==='POST',405,'不支援此操作');
    const data=await body(req);
    const c=conversationFor(user,id);
    const account=accountFor(c);
    const draftKey=keyFor(user,c);
    const requestKey=[draftKey,data.requestId].join('/');
    if(action==='send' && db.requests[requestKey]){
      const result=db.requests[requestKey];
      requireRule(result.status!=='failed',409,'Instagram 拒絕發送，請確認存取權杖及訊息權限');
      return json(res,result);
    }
    if(action==='read'){
      db.read[user.id]??={};
      db.read[user.id][id]=Math.max(db.read[user.id][id]||0,Math.min(c.messages.length,Math.max(0,Number(data.seen)||0)));
      await persist();
      return json(res,{});
    }
    if(action==='draft'){
      requireRule(typeof data.text==='string' && data.text.length<=4000,400,'草稿最多 4000 字元');
      db.drafts[draftKey]=data.text;
      await persist();
      return json(res,{});
    }
    if(action==='retry'||action==='translate'){
      const m=c.messages.find(item=>item.id===data.messageId);
      if(action==='retry'){
        requireRule(m?.translationState==='failed',409,'這則訊息目前無法重試');
        void translate(c,m);
      }else{
        requireRule(account.mode==='receive'&&liveTranslation,409,'工作區尚未啟用實際訊息翻譯');
        requireRule(m?.text&&/\p{L}/u.test(m.text)&&!/^https?:\/\/\S+$/i.test(m.text.trim()),400,'這則訊息沒有可翻譯的文字');
        void translate(c,m,db.language);
      }
      return json(res,{});
    }
    if(action==='simulate'){
      requireRule(account.mode==='ready',409,'此帳號目前無法模擬收訊');
      const eventId=String(data.eventId||randomUUID());
      const eventKey=[account.id,c.id,eventId].join('/');
      if(db.events[eventKey]) return json(res,{});
      const phrase=phrases[Number(data.phrase)] || phrases[1];
      const m={id:randomUUID(),at:Date.now(),direction:'in',...(data.type==='video'?{type:'影片'}:{text:phrase[0]})};
      if(eligible(m,db.language)){m.language=db.language;m.translationState='pending';}
      db.events[eventKey]=m.id;
      c.messages.push(m);
      c.at=m.at;
      if(c.state==='done') c.state=c.owner?'active':'new';
      c.version++;
      await commit([c.accountId]);
      setTimeout(()=>void translate(c,m),160);
      return json(res,{});
    }
    requireRule(c.version===data.version,409,'對話已有更新，請確認新內容後再操作。');
    if(action==='acknowledge_send'){
      requireRule(account.assignee===user.id&&c.awaitingInstagramSend,403,'只有承接人可以解除待確認狀態');
      delete c.awaitingInstagramSend;
    }else if(action==='complete' || action==='reopen'){
      requireRule(c.owner===user.id || privileged(user),403,'此對話由其他同事處理');
      c.state=action==='complete'?'done':c.owner?'active':'new';
    }else if(action==='send'){
      requireRule(account.assignee===user.id && c.state==='active',403,'只有承接此社群帳號的使用者可以回覆');
      requireRule((account.mode==='ready'||igCanSend(account)) && !block(c),409,block(c)||'此帳號僅能在官網操作');
      requireRule(typeof data.text==='string' && data.text.trim().length && data.text.length<=4000,400,'請輸入 1 至 4000 字元');
      requireRule(typeof data.requestId==='string' && /^[a-z0-9-]{8,64}$/i.test(data.requestId),400,'缺少發送請求識別碼');
      if(igCanSend(account))return json(res,await sendInstagram(user,c,account,data,draftKey,requestKey));
      const m={id:randomUUID(),direction:'out',text:data.text,by:user.id,at:Date.now(),accountId:account.id,status:'simulated'};
      if(eligible(m,db.language)){m.language=db.language;m.translationState='pending';}
      c.messages.push(m);
      c.at=m.at;
      if(m.translationState==='pending') setTimeout(()=>void translate(c,m),160);
      db.drafts[draftKey]='';
      db.requests[requestKey]={messageId:m.id};
    }else requireRule(false,404,'找不到此功能');
    c.version++;
    audit(user,c,action);
    await commit([c.accountId]);
    return json(res,action==='send'?db.requests[requestKey]:{});
  }catch(error){
    if(!error.status) console.error(error.code||error.name);
    if(!res.headersSent) json(res,{error:error.status?error.message:'本機服務暫時無法處理'},error.status||500);
    else res.end();
  }
}
export const server=createServer({requestTimeout:15000,headersTimeout:10000,connectionsCheckingInterval:5000},(req,res)=>{
  if((workspaceStore||igEnabled||metaAds) && req.url.startsWith('/api/'))void withState(()=>dispatch(req,res));
  else void dispatch(req,res);
});
server.listen(port,bind,()=>{
  console.log('Veloce '+localOrigin);
  for(const c of db.conversations) for(const m of c.messages){
    if(m.translationState==='pending') void translate(c,m);
    else if(m.id==='reply' && !m.translation && !m.translationState) void translate(c,m,'zh-Hant');
  }
});




