import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, generateKeyPairSync, verify } from 'node:crypto';
import { rmSync } from 'node:fs';
import { once } from 'node:events';
import { connectors, googleServiceAccountToken, googleTranslation } from './integrations.mjs';

import { openNeonWorkspace, newWorkspace } from './workspace-store.mjs';
import { browserTranslation } from './public/local-translation.mjs';
import { openInstagramToken, sealInstagramToken, unifiedInstagram } from './instagram-onboarding.mjs';
import { metaInstagramAds, validateInstagramAd } from './instagram-ads.mjs';

test('Instagram 私訊廣告：廣告組合保持暫停，啟用前核對 Meta 的預算與目的地',async()=>{
  const now=Date.now();
  const input=validateInstagramAd({account:'123',page:'456',name:'Test',message:'Hello',countries:'us, US',
    budget:2500,end:new Date(now+86400000).toISOString(),image:Buffer.from('fake png bytes').toString('base64'),standard:true},now);
  assert.deepEqual(input.countries,['US']);
  assert.equal(validateInstagramAd({...input,countries:'US',standard:false},now),null);
  const ids={}, calls=[];
  let metaBudget=input.budget;
  const ads=metaInstagramAds('test-marketing-token',{transport:async(url,options)=>{
    const path=new URL(url).pathname.split('/').at(-1);
    calls.push(path);
    assert.equal(options.headers.Authorization,'Bearer test-marketing-token');
    if(options.method==='GET')return Response.json({
      act_123:{account_status:1,currency:'USD'},456:{instagram_business_account:{id:'789'}},
      101:{status:'PAUSED'},102:{lifetime_budget:metaBudget,end_time:input.end,campaign_id:'101',destination_type:'INSTAGRAM_DIRECT'},
      104:{adset_id:'102'},
    }[path]);
    if(['campaigns','adsets','ads'].includes(path))assert.equal(options.body.get('status'),'PAUSED');
    if(path==='adsets'){
      assert.equal(options.body.get('destination_type'),'INSTAGRAM_DIRECT');
      assert.equal(options.body.get('lifetime_budget'),'2500');
    }
    if(path==='adcreatives'){
      const creative=JSON.parse(options.body.get('object_story_spec'));
      assert.equal(creative.instagram_user_id,'789');
      assert.equal(creative.link_data.call_to_action.type,'INSTAGRAM_MESSAGE');
    }
    if(path==='adimages')return Response.json({images:{upload:{hash:'example-hash'}}});
    return Response.json({id:({campaigns:'101',adsets:'102',adcreatives:'103',ads:'104'})[path]});
  }});
  await ads.verify(input,'789');
  await ads.createPaused(input,'789','@example',(kind,id)=>{ids[kind]=id;});
  assert.deepEqual(calls.slice(2),['adimages','campaigns','adsets','adcreatives','ads']);
  assert.deepEqual(ids,{campaign:'101',adset:'102',creative:'103',ad:'104'});
  await ads.verifyActivation({ids,budget:input.budget,end:input.end});
  metaBudget++;
  await assert.rejects(ads.verifyActivation({ids,budget:input.budget,end:input.end}),{status:409});
});

test('Instagram Unified Login：使用同一應用程式查詢授權帳號並訂閱私訊',async()=>{
  const calls=[];
  const redirect='https://veloce.example.test/oauth/instagram/callback';
  const client=unifiedInstagram({appId:'111',secret:'test-only-secret',configId:'222',redirect,transport:async(url,options)=>{
    const request=new URL(url);
    calls.push(request.pathname);
    assert.equal(request.origin,'https://graph.facebook.com');
    if(request.pathname.endsWith('/oauth/access_token')){
      assert.equal(request.searchParams.get('redirect_uri'),redirect);
      assert.equal(request.searchParams.get('code'),'example-code');
      return Response.json({access_token:'test-token'});
    }
    assert.equal(options.headers.Authorization,'Bearer test-token');
    if(request.pathname.endsWith('/assigned_instagram_accounts')){
      if(request.searchParams.has('after'))return Response.json({data:[{id:'456',username:'second'}]});
      return Response.json({data:[{id:'123',username:'first'}],paging:{next:'https://example.test/ignored',cursors:{after:'next'}}});
    }
    assert.equal(request.pathname,'/v27.0/456/subscribed_apps');
    assert.equal(options.method,'POST');
    assert.equal(request.searchParams.get('subscribed_fields'),'messages');
    return Response.json({success:true});
  }});
  const url=new URL(client.authorizationUrl('test-state'));
  assert.equal(url.searchParams.get('config_id'),'222');
  assert.equal(url.searchParams.get('state'),'test-state');
  const authorization=await client.authorize('example-code');
  assert.deepEqual(authorization.accounts,[{id:'123',username:'first'},{id:'456',username:'second'}]);
  await client.subscribe('456',authorization.token);
  assert.equal(calls.length,4);
  const key=Buffer.alloc(32,42);
  const encrypted=sealInstagramToken(authorization.token,key,'456');
  assert.notEqual(encrypted,authorization.token);
  assert.equal(openInstagramToken(encrypted,key,'456'),authorization.token);
  assert.equal(openInstagramToken(encrypted,key,'123'),null);
});

test('瀏覽器本機翻譯：首次下載，後續依原文語言自動翻譯',async()=>{
  const downloaded=new Set();
  const calls=[];
  const Detector={
    availability:async()=> 'downloadable',
    create:async()=>({detect:async text=>[{detectedLanguage:text.startsWith('Bon')?'fr':'en-US'}]}),
  };
  const Translator={
    availability:async({sourceLanguage,targetLanguage})=>downloaded.has(sourceLanguage+'/'+targetLanguage)?'available':'downloadable',
    create:async({sourceLanguage,targetLanguage})=>{
      const pair=sourceLanguage+'/'+targetLanguage;
      calls.push(pair);
      downloaded.add(pair);
      return {translate:async text=>text==='Hello'?'你好':'您好'};
    },
  };
  const local=browserTranslation({LanguageDetector:Detector,Translator});
  assert.equal(browserTranslation({}).supported,false);
  assert.deepEqual(await local.translate('Hello','zh-Hans'),{state:'download'});
  assert.equal(await local.enable('zh-Hans'),true);
  assert.deepEqual(await local.translate('Hello','zh-Hans'),{state:'ready',translation:'你好'});
  assert.deepEqual(await local.translate('Hello','en'),{state:'ready'});
  assert.deepEqual(await local.translate('Bonjour','zh-Hans'),{state:'download'});
  assert.equal(await local.enable('zh-Hans'),true);
  assert.deepEqual(await local.translate('Bonjour','zh-Hans'),{state:'ready',translation:'您好'});
  assert.deepEqual(calls,['en/zh','fr/zh']);
});

test('翻譯服務帳戶：簽署憑證並共用短期權杖',async()=>{
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const credentials=JSON.stringify({
    client_email:'translation@example.test',
    private_key:privateKey.export({type:'pkcs8',format:'pem'}),
  });
  let requests=0;
  const token=googleServiceAccountToken(credentials,async(url,options)=>{
    assert.equal(url,'https://oauth2.googleapis.com/token');
    const [header,claims,signature]=options.body.get('assertion').split('.');
    assert.ok(verify('RSA-SHA256',Buffer.from(header+'.'+claims),publicKey,Buffer.from(signature,'base64url')));
    assert.equal(JSON.parse(Buffer.from(claims,'base64url')).scope,'https://www.googleapis.com/auth/cloud-translation');
    requests++;
    return Response.json({access_token:'test-access-token',expires_in:3600});
  });
  assert.deepEqual(await Promise.all([token(),token()]),['test-access-token','test-access-token']);
  assert.equal(await token(),'test-access-token');
  assert.equal(requests,1);
});

test('TikTok 私訊契約：需授權、原文傳送、明確拒絕與未知結果',async()=>{
  const args={businessId:'ig-independent-business',conversationId:'example-conversation',token:'test-token',text:'  保留原文  '};
  assert.equal((await connectors.TikTok.sendText(args,()=>assert.fail('未授權時不可發出請求'))).state,'blocked');
  const input={...args,approved:true};
  const accepted=await connectors.TikTok.sendText(input,async(url,options)=>{
    assert.match(url,/\/v1\.3\/business\/message\/send\/$/);
    assert.equal(options.headers['Access-Token'],args.token);
    assert.deepEqual(JSON.parse(options.body),{
      business_id:args.businessId,recipient_type:'CONVERSATION',recipient:args.conversationId,message_type:'TEXT',text:{body:args.text},
    });
    return Response.json({code:0,data:{message:{message_id:'test-message'}}});
  });
  assert.deepEqual(accepted,{state:'accepted',id:'test-message'});
  assert.deepEqual(await connectors.TikTok.sendText(input,async()=>Response.json({code:123})),{state:'failed',code:123});
  assert.deepEqual(await connectors.TikTok.sendText(input,async()=>{throw new Error('timeout');}),{state:'unknown'});
});

test('Neon 儲存：重啟保留資料、比較版本、防止匯入覆蓋',async()=>{
  let row;
  const fake={async query(statement,params){
    if(statement.includes('CREATE TABLE'))return [];
    if(statement.startsWith('INSERT')){
      row??={revision:0,document:JSON.parse(params[0])};
      return [];
    }
    if(statement.startsWith('SELECT'))return [structuredClone(row)];
    if(statement.startsWith('UPDATE')){
      if(row.revision!==params[1])return [];
      if(statement.includes('jsonb_array_length')&&['accounts','members','conversations'].some(name=>row.document[name].length))return [];
      row={revision:row.revision+1,document:JSON.parse(params[0])};
      return [{revision:String(row.revision)}];
    }
    throw new Error('Unexpected query');
  }};
  const opened=()=>openNeonWorkspace('postgresql://test:fake@example.test/veloce',newWorkspace(),{connect:()=>fake});
  const first=await opened();
  const stale=await opened();
  first.data.members.push({id:'primary',role:'主帳戶'});
  first.data.accounts.push({id:'1',assignee:'primary'});
  first.data.conversations.push({id:'1',messages:[{text:'仍然保存'}]});
  await first.save(first.data);
  await assert.rejects(stale.save(stale.data),/其他程序更新/);
  const restarted=await opened();
  assert.equal(restarted.data.members[0].id,'primary');
  assert.equal(restarted.data.accounts[0].assignee,'primary');
  assert.equal(restarted.data.conversations[0].messages[0].text,'仍然保存');
  await assert.rejects(restarted.importIntoEmpty(newWorkspace()),/匯入已取消/);
  row=undefined;
  const empty=await opened();
  await empty.importIntoEmpty(restarted.data);
  const migrated=await opened();
  assert.deepEqual(migrated.data,restarted.data);
});


test('本機身分：建立主帳戶、一次性邀請、子帳戶隔離與即時停用',async t=>{
  const port=4179;
  const origin='http://127.0.0.1:'+port;
  const store=new URL('./.local/workspace-test.json',import.meta.url);
  rmSync(store,{force:true});
  const mockGraph=`
    const upstream=globalThis.fetch;
    let sent=false;
    globalThis.fetch=async (url,options)=>{
      if(url==='https://translate.googleapis.com/v3/projects/test-project/locations/global:translateText'){
        if(options.headers.Authorization!=='Bearer translation-test-token')return Response.json({}, {status:403});
        const {contents,targetLanguageCode}=JSON.parse(options.body);
        return Response.json({translations:[{translatedText:targetLanguageCode+': '+contents[0]}]});
      }
      if(url!=='https://graph.facebook.com/v27.0/123456/messages')return upstream(url,options);
      const data=JSON.parse(options.body);
      if(options.headers.Authorization!=='Bearer test-send-token'||data.recipient.id!=='222')return Response.json({error:{}},{status:403});
      if(data.message.text==='關閉結果測試')throw new Error('test timeout');
      if(data.message.text!=='  保留 Instagram 原文  '||sent)return Response.json({error:{}},{status:400});
      sent=true;
      return Response.json({message_id:'instagram-result'});
    };
  `;
  const child=spawn(process.execPath,['--import=data:text/javascript,'+encodeURIComponent(mockGraph),'server.mjs'],{
    cwd:new URL('./',import.meta.url),
    env:{...process.env,AUTH_MODE:'local',DEMO_TEST:'1',DEMO_PORT:String(port),TRANSLATION_APPROVED:'1',
      VELOCE_WINDOWS_DOWNLOAD_URL:'https://downloads.example.test/Veloce-Setup.exe',
      GOOGLE_CLOUD_PROJECT:'test-project',GOOGLE_TRANSLATION_ACCESS_TOKEN:'translation-test-token',
      IG_WEBHOOK_ACCOUNT_ID:'123456',IG_WEBHOOK_USERNAME:'webhook_test',
      IG_WEBHOOK_VERIFY_TOKEN:'example-test-token-1234567890',IG_WEBHOOK_APP_SECRET:'test-only-secret',
      IG_SEND_ACCESS_TOKEN:'test-send-token'},
  });
  t.after(async()=>{child.kill();if(child.exitCode===null&&child.signalCode===null)await once(child,'exit');rmSync(store,{force:true});});
  const signal=AbortSignal.timeout(10000);
  await once(child.stdout,'data',{signal});
  const request=(path,payload,token,source=origin)=>fetch(origin+path,{
    signal,method:payload===undefined?'GET':'POST',
    headers:{origin:source,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
    body:payload===undefined?undefined:JSON.stringify(payload),
  });
  const primary={name:'Primary',email:'main@example.test',password:'fictitious-strong-pass! 1'};
  assert.deepEqual(await (await request('/api/auth')).json(),{mode:'local',needsSetup:true});
  assert.match(await (await request('/')).text(),/href="\/register"/);
  assert.match(await (await request('/')).text(),/href="\/downloads\/Veloce-Setup\.exe"/);
  for(const page of ['/register','/login','/invite','/dashboard']){
    const html=await request(page);
    assert.equal(html.status,200);
    assert.match(await html.text(),/src="\/app\.js"/);
  }
  const download=await fetch(origin+'/downloads/Veloce-Setup.exe',{redirect:'manual',signal});
  assert.equal(download.status,302);
  assert.equal(download.headers.get('location'),'https://downloads.example.test/Veloce-Setup.exe');
  assert.equal((await request('/api/setup',primary,undefined,'http://unrelated.example.test')).status,403);
  assert.equal((await request('/api/setup',{...primary,password:'short'})).status,400);
  const contenders=await Promise.all([request('/api/setup',primary),request('/api/setup',primary)]);
  assert.deepEqual(contenders.map(item=>item.status).sort(),[200,409]);
  const {token:main}=await contenders.find(item=>item.ok).json();
  const webhook=origin+'/webhooks/instagram';
  const challenge='?hub.mode=subscribe&hub.challenge=4321&hub.verify_token=';
  assert.equal((await fetch(webhook+challenge+'wrong',{signal})).status,403);
  assert.equal(await (await fetch(webhook+challenge+'example-test-token-1234567890',{signal})).text(),'4321');
  const event={sender:{id:'222'},recipient:{id:'123456'},timestamp:Date.now(),message:{mid:'example-message',text:'Instagram 測試私訊'}};
  const payload=JSON.stringify({object:'instagram',entry:[
    {id:'777',messaging:[event]},
    {id:'123456',messaging:[event,{...event,message:{...event.message,mid:'echo',is_echo:true}}]},
  ]});
  const signed='sha256='+createHmac('sha256','test-only-secret').update(payload).digest('hex');
  const deliver=signature=>fetch(webhook,{method:'POST',headers:{'x-hub-signature-256':signature},body:payload,signal});
  assert.equal((await deliver('sha256='+'0'.repeat(64))).status,403);
  assert.equal((await deliver(signed)).status,200);
  assert.equal((await deliver(signed)).status,200);
  const workspace=await (await request('/api/state',undefined,main)).json();
  const ig=workspace.accounts.find(account=>account.handle==='@webhook_test');
  assert.equal(ig.mode,'receive');
  assert.equal(ig.canSend,true);
  assert.equal(workspace.conversations.length,1);
  const igPath='/api/conversations/'+workspace.conversations[0].id;
  const inbox=await (await request(igPath,undefined,main)).json();
  assert.deepEqual(inbox.messages.map(message=>message.text),['Instagram 測試私訊']);
  const send={text:'  保留 Instagram 原文  ',version:inbox.version,requestId:'first-instagram-message',recipient:'ignored'};
  const delivered=await (await request(igPath+'/send',send,main)).json();
  assert.equal(delivered.status,'accepted');
  assert.deepEqual(await (await request(igPath+'/send',send,main)).json(),delivered);
  const afterSend=await (await request(igPath,undefined,main)).json();
  assert.equal(afterSend.messages.at(-1).text,send.text);
  const waitForTranslation=async (messageId,translation)=>{
    for(let attempt=0;attempt<20;attempt++){
      const conversation=await (await request(igPath,undefined,main)).json();
      if(conversation.messages.find(message=>message.id===messageId)?.translation===translation)return;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.fail('未儲存預期的譯文');
  };
  await waitForTranslation(inbox.messages[0].id,'zh-TW: '+event.message.text);
  await waitForTranslation(delivered.messageId,'zh-TW: '+send.text);
  assert.equal((await request('/api/settings',{language:'en'},main)).status,200);
  assert.equal((await request(igPath+'/translate',{messageId:inbox.messages[0].id},main)).status,200);
  await waitForTranslation(inbox.messages[0].id,'en: '+event.message.text);
  const rejected=await request(igPath+'/send',{text:'明確拒絕',version:afterSend.version,requestId:'explicit-denial'},main);
  assert.equal(rejected.status,409);
  const afterRejection=await (await request(igPath,undefined,main)).json();
  assert.equal(afterRejection.messages.length,2);
  const uncertain=await (await request(igPath+'/send',{text:'關閉結果測試',version:afterRejection.version,requestId:'timeout-test'},main)).json();
  assert.equal(uncertain.status,'unknown');
  const afterTimeout=await (await request(igPath,undefined,main)).json();
  assert.equal(afterTimeout.messages.at(-1).status,'unknown');
  assert.equal((await request(igPath+'/send',{...send,version:afterTimeout.version,requestId:'attempt-again'},main)).status,409);
  assert.equal((await request(igPath+'/acknowledge_send',{version:afterTimeout.version},main)).status,200);
  assert.equal((await (await request(igPath,undefined,main)).json()).blocked,null);
  assert.equal((await request('/api/login',{id:'hsu'})).status,401);
  assert.equal((await request('/api/login',{...primary,password:'wrong'})).status,401);
  const result=await request('/api/login',{email:'MAIN@example.test',password:primary.password});
  assert.equal(result.status,200);
  const member={name:'Operator',email:'member@example.test',password:'fictitious-strong-pass! 2'};
  const invite=await (await request('/api/invitations',{email:member.email},main)).json();
  const accepted=await request('/api/invitation/accept',{...member,code:invite.code});
  assert.equal(accepted.status,200);
  const {user:sub,token:subToken}=await accepted.json();
  assert.equal(sub.role,'子帳戶');
  assert.equal((await request('/api/operations',undefined,subToken)).status,403);
  assert.equal((await request('/api/operations',{action:'account'},subToken)).status,403);
  const ops='/api/operations?day=2026-12-14';
  assert.equal((await request('/api/operations',{action:'account',platform:'Meta',name:'測試帳號',externalId:'12345',budget:3000},main)).status,200);
  const {accounts:[ad]}=await (await request(ops,undefined,main)).json();
  const spend={action:'spend',day:'2026-12-14',account:ad.id,creative:'測試素材',spend:4000,results:2};
  assert.equal((await request('/api/operations',spend,main)).status,200);
  assert.equal((await request('/api/operations',{...spend,spend:4500},main)).status,200);
  const daily=await (await request(ops,undefined,main)).json();
  assert.equal(daily.accounts[0].spend,4500);
  assert.equal(daily.accounts[0].overBudget,true);
  assert.equal(daily.creatives.length,1);
  const exported=await request('/api/operations/export?day=2026-12-14',undefined,main);
  assert.equal(exported.status,200);
  assert.match(await exported.text(),/Excel\.Sheet/);
  assert.equal((await request('/api/profile',{name:'Someone'})).status,401);
  assert.equal((await request('/api/profile',{name:'   '},main)).status,400);
  const renamed=await (await request('/api/profile',{name:'  新顯示名稱  ',id:sub.id},main)).json();
  assert.equal(renamed.user.name,'新顯示名稱');
  assert.notEqual(renamed.user.id,sub.id);
  const renamedSub=await (await request('/api/profile',{name:'新子帳戶名稱'},subToken)).json();
  assert.equal(renamedSub.user.id,sub.id);
  assert.equal(renamedSub.user.name,'新子帳戶名稱');
  assert.equal((await request('/api/invitation/accept',{...member,code:invite.code})).status,400);
  assert.equal((await request('/api/members',undefined,subToken)).status,403);
  assert.equal((await request('/api/invitations',{email:'no@example.test'},subToken)).status,403);
  assert.equal((await request('/api/state',undefined,subToken)).status,200);
  const directory=await (await request('/api/members',undefined,main)).json();
  assert.equal(directory.members.length,2);
  assert.equal(directory.members.find(person=>person.id===sub.id).name,'新子帳戶名稱');
  assert.equal(directory.members.find(person=>person.id===renamed.user.id).email,primary.email);
  assert.ok(directory.members.every(person=>!person.hash&&!person.salt));
  assert.equal((await request('/api/accounts',{platform:'Instagram',handle:'@verified_demo',alias:''},subToken)).status,403);
  const assignment='/api/accounts/'+ig.id+'/assignment';
  assert.equal((await request(assignment,{assignee:sub.id},main)).status,200);
  const assigned=await (await request(igPath,undefined,subToken)).json();
  assert.equal((await request(igPath+'/complete',{version:assigned.version},subToken)).status,200);
  const archived=await (await request(igPath,undefined,subToken)).json();
  assert.equal(archived.state,'done');
  assert.equal((await request(igPath+'/reopen',{version:archived.version},subToken)).status,200);
  const reopened=await (await request(igPath,undefined,subToken)).json();
  assert.equal(reopened.state,'active');
  assert.equal((await request(igPath+'/complete',{version:reopened.version},subToken)).status,200);
  assert.equal((await deliver(signed)).status,200);
  assert.equal((await (await request(igPath,undefined,subToken)).json()).state,'done');
  const newPayload=payload.replaceAll('example-message','next-message');
  const newSignature='sha256='+createHmac('sha256','test-only-secret').update(newPayload).digest('hex');
  assert.equal((await fetch(webhook,{method:'POST',headers:{'x-hub-signature-256':newSignature},body:newPayload,signal})).status,200);
  assert.equal((await (await request(igPath,undefined,subToken)).json()).state,'active');
  const disable='/api/members/'+sub.id+'/status';
  assert.equal((await request(disable,{disabled:true},main)).status,200);
  assert.equal((await request('/api/state',undefined,subToken)).status,401);
  assert.equal((await request('/api/login',member)).status,401);
  assert.equal((await (await request('/api/state',undefined,main)).json()).accounts.find(item=>item.id===ig.id).assignee,null);
  assert.equal((await request(assignment,{assignee:sub.id},main)).status,400);
  assert.equal((await request(disable,{disabled:false},main)).status,200);
  const again=await (await request('/api/login',member)).json();
  assert.notEqual(again.token,subToken);
  assert.equal((await (await request('/api/state',undefined,again.token)).json()).accounts.length,0);
});

test('展示 API：帳號承接、分配、隔離、草稿、原文發送、去重、翻譯', async t => {
  const origin='http://127.0.0.1:4178';
  const state=new URL('./.local/test.json',import.meta.url);
  rmSync(state,{force:true});
  const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('./',import.meta.url),env:{...process.env,DEMO_TEST:'1',DEMO_PORT:'4178'}});
  t.after(async()=>{child.kill();if(child.exitCode===null && child.signalCode===null)await once(child,'exit');rmSync(state,{force:true});});
  const timeout=AbortSignal.timeout(8000);
  await once(child.stdout,'data',{signal:timeout});
  async function request(path,token,payload) {
    return fetch(origin+path,{signal:timeout,headers:{origin,authorization:token?'Bearer '+token:'','content-type':'application/json'},method:payload===undefined?'GET':'POST',body:payload===undefined?undefined:JSON.stringify(payload)});
  }
  const login=async id=>(await (await request('/api/login',null,{id})).json()).token;
  const [lin,chen,main]=await Promise.all(['lin','chen','hsu'].map(login));
  const path='/api/conversations/2';
  assert.equal((await request('/api/state')).status,401);
  assert.equal((await request('/api/events')).status,401);
  assert.equal((await request('/api/conversations/6',chen)).status,404);
  assert.equal((await request('/api/conversations/6/export',chen)).status,404);
  const fullExport=await request('/api/conversations/1/export',lin);
  assert.match(fullExport.headers.get('content-disposition'),/conversation-1\.txt/);
  assert.match(await fullExport.text(),/想了解工作室的拍攝方案。/);
  assert.deepEqual(await (await request('/api/search?q=%E6%8B%8D%E6%94%9D%E6%96%B9%E6%A1%88',lin)).json(),['1']);
  assert.deepEqual(await (await request('/api/search?q=confirm%20the%20total',chen)).json(),[]);
  const initial=await (await request('/api/state',main)).json();
  assert.deepEqual(initial.conversations.filter(c=>c.name==='Olivia Bennett').map(c=>c.accountId),['1','2']);
  const initialLin=await (await request('/api/state',lin)).json();
  assert.deepEqual(initialLin.accounts.map(a=>a.id),['1','5']);
  const version=async()=> (await (await request(path,main)).json()).version;
  const before=await version();
  const assignment='/api/accounts/2/assignment';
  assert.equal((await request(assignment,chen,{assignee:'lin'})).status,403);
  assert.equal((await request(path+'/claim',chen,{version:before})).status,404);
  const subscriptions=new AbortController();
  const stream=await fetch(origin+'/api/events',{headers:{authorization:'Bearer '+chen},signal:subscriptions.signal});
  t.after(()=>subscriptions.abort());
  const reader=stream.body.getReader();
  await reader.read();
  assert.equal((await request(path+'/draft',chen,{text:'舊承接人草稿'})).status,200);
  assert.equal((await request(assignment,main,{assignee:'lin'})).status,200);
  assert.match(new TextDecoder().decode((await reader.read()).value),/update/);
  await reader.cancel();
  const after=await version();
  assert.ok(after>before);
  assert.equal((await request(path+'/send',chen,{version:after,text:'不得發送',requestId:'blocked-request'})).status,404);
  assert.equal((await request(path+'/export',chen)).status,404);
  assert.equal((await request('/api/conversations/4',chen)).status,404);
  assert.equal((await (await request('/api/conversations/4',lin)).json()).owner,'lin');
  const next=lin;
  assert.equal((await (await request(path,next)).json()).draft,'');
  const text='  Friday 可以。\n第二行  ';
  const payload={version:after,text,requestId:'same-request'};
  const results=await Promise.all([request(path+'/send',next,payload),request(path+'/send',next,payload)]);
  assert.ok(results.every(r=>r.ok));
  assert.deepEqual(await results[0].json(),await results[1].json());
  assert.equal((await (await request(path,next)).json()).messages.at(-1).text,text);
  const demoReply=await request(path+'/send',next,{version:await version(),text:'Friday works for me.',requestId:'translate-reply'});
  assert.equal(demoReply.status,200);
  await Promise.all([request(path+'/simulate',lin,{eventId:'repeat-event',phrase:3}),request(path+'/simulate',main,{eventId:'repeat-event',phrase:3})]);
  const pending=await (await request(path,next)).json();
  assert.equal(pending.messages.at(-1).translation,undefined);
  await new Promise(resolve=>setTimeout(resolve,1000));
  const translated=await (await request(path,next)).json();
  assert.equal(translated.messages.at(-1).translation,'你好！請問可以在星期六送貨嗎？');
  assert.equal(translated.messages.find(m=>m.text==='Friday works for me.').translation,'我星期五可以。');
  assert.match(await (await request(path+'/export',next)).text(),/Friday works for me\.\r\n譯文 \(zh-Hant\) 我星期五可以。/);
  assert.equal(translated.messages.filter(m=>m.text?.startsWith('Bonjour')).length,1);
  assert.equal((await request(path+'/send',next,{version:after,text:'stale',requestId:'stale-request'})).status,409);
  assert.equal((await request('/api/settings',lin,{language:'zh-Hans'})).status,403);
  assert.equal((await request('/api/settings',main,{language:'zh-Hans'})).status,200);
  await request(path+'/simulate',lin,{eventId:'simplified-incoming',phrase:1});
  await request(path+'/send',next,{version:await version(),text:'Yes, Friday at 3 PM works for us.',requestId:'simplified-reply'});
  await new Promise(resolve=>setTimeout(resolve,1000));
  const simplified=await (await request(path,next)).json();
  assert.equal(simplified.messages.find(m=>m.text==='Could we visit the studio around 3 PM?').translation,'我们可以在下午 3 点左右到工作室吗？');
  assert.equal(simplified.messages.at(-1).translation,'可以，我们星期五下午 3 点有空。');
  assert.equal(simplified.messages.at(-1).language,'zh-Hans');
  await request('/api/settings',main,{large:true});
  assert.equal((await (await request('/api/state',main)).json()).accounts.length,50);
  await request(assignment,main,{assignee:'chen'});
  assert.equal((await (await request(path,chen)).json()).draft,'舊承接人草稿');
  assert.equal((await request(path,lin)).status,404);
  const created=await request('/api/accounts',chen,{platform:'Instagram',handle:'@chen_demo',alias:'陳柏宇展示'});
  assert.equal(created.status,201);
  const {account}=await created.json();
  assert.equal(account.assignee,'chen');
  assert.ok((await (await request('/api/state',main)).json()).accounts.some(a=>a.id===account.id));
  assert.ok(!(await (await request('/api/state',lin)).json()).accounts.some(a=>a.id===account.id));
  assert.equal((await request('/api/accounts',lin,{platform:'Instagram',handle:'CHEN_DEMO',alias:''})).status,409);
  assert.equal((await request('/api/logout',chen,{})).status,200);
  assert.equal((await request('/api/state',chen)).status,401);
  assert.equal((await request('/api/state',lin)).status,200);
});
test('連接器契約：驗證原始簽章、隔離回音、保留原文與未知結果', async()=>{
  const raw=Buffer.from('{"object":"page"}');
  const signature='sha256='+createHmac('sha256','mock').update(raw).digest('hex');
  assert.ok(connectors.Facebook.verify(raw,signature,'mock'));
  assert.ok(!connectors.Facebook.verify(raw,signature,'bad'));
  const events=connectors.Facebook.parse({object:'page',entry:[{id:'1',messaging:[{sender:{id:'1'},recipient:{id:'2'},message:{mid:'m',is_echo:true,text:'a'}}]}]});
  assert.equal(events[0].direction,'echo');
  let sent;
  const result=await connectors.Facebook.sendText({account:'1',version:'v27.0',token:'mock',recipient:'2',text:' 保留文字 '},async(url,options)=>{
    sent=[url,JSON.parse(options.body)];
    return Response.json({message_id:'m'});
  });
  assert.equal(result.state,'accepted');
  assert.equal(sent[1].message.text,' 保留文字 ');
  assert.equal((await connectors.Instagram.sendText({account:'1',version:'v27.0',token:'mock',recipient:'2',text:'a'},async()=>{throw new Error('timeout');})).state,'unknown');
});
test('翻譯供應商契約：僅傳單則純文字並要求管理員核准',async()=>{
  assert.throws(()=>googleTranslation({project:'demo',token:async()=>''}));
  const provider=googleTranslation({project:'demo',approved:true,token:async()=>'mock',transport:async(_url,options)=>{
    assert.deepEqual(JSON.parse(options.body),{contents:['A $120\nhttps://example.com'],mimeType:'text/plain',targetLanguageCode:'zh-TW'});
    return Response.json({translations:[{translatedText:'A $120\nhttps://example.com'}]});
  }});
  assert.equal(await provider.translate('A $120\nhttps://example.com','zh-Hant'),'A $120\nhttps://example.com');
});


