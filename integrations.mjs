import { createHmac, sign, timingSafeEqual } from 'node:crypto';
import { phrases, replyExamples } from './seed.mjs';

const simplified = [
  '这周五下午你还有空吗？',
  '我们可以在下午 3 点左右到工作室吗？',
  '谢谢！我会和团队确认后再回复你。',
  '你好！请问可以在星期六送货吗？',
  '你好！我想预约两人的拍摄时段。',
  '可以确认总额是 $120 吗？',
  '你好，请问目前还有吗？',
  '嗨，Olivia！很乐意帮忙。你哪一天最方便？',
  '我星期五可以。',
  '可以，我们星期五下午 3 点有空。',
  '谢谢！',
  '你好',
  '谢谢',
  '不客气。',
  '我可以怎么帮你？',
];

export const offlineTranslation = {
  async translate(text, target) {
    await new Promise(resolve => setTimeout(resolve, 650));
    if (target === 'en' && /^[\x00-\x7F]+$/.test(text)) return text;
    const dictionary=[...phrases,...replyExamples];
    const variants=target==='zh-Hans'
      ?dictionary.flatMap(([source,traditional],i)=>[[source,simplified[i]],[traditional,simplified[i]],[simplified[i],simplified[i]]])
      :target==='zh-Hant'?dictionary:dictionary.flatMap(([source,traditional],i)=>[[traditional,source],[simplified[i],source]]);
    const lookup=value=>variants.find(([source])=>source.toLowerCase()===value.trim().toLowerCase())?.[1];
    const direct=lookup(text);
    if(direct)return direct;
    const lines=text.split('\n').map(line=>line.trim()?lookup(line):line);
    if(lines.some(line=>line===undefined))throw new Error('展示資料沒有此組譯文');
    return lines.join('\n');
  },
};

export function googleServiceAccountToken(credentials, transport = fetch) {
  let cached, expires=0, pending;
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const endpoint='https://oauth2.googleapis.com/token';
  async function refresh(){
    const {client_email,private_key}=JSON.parse(credentials);
    const now=Math.floor(Date.now()/1000);
    const claims=encode({iss:client_email,scope:'https://www.googleapis.com/auth/cloud-translation',aud:endpoint,iat:now,exp:now+3600});
    const unsigned=encode({alg:'RS256',typ:'JWT'})+'.'+claims;
    const assertion=unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),private_key).toString('base64url');
    const response=await transport(endpoint,{
      method:'POST',
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),
      signal:AbortSignal.timeout(10000),
    });
    if(!response.ok)throw new Error('無法取得翻譯服務權杖');
    const {access_token,expires_in}=await response.json();
    if(typeof access_token!=='string'||!Number.isFinite(expires_in))throw new Error('翻譯服務權杖格式錯誤');
    cached=access_token;
    expires=Date.now()+(expires_in-60)*1000;
    return cached;
  }
  return async()=>{
    if(Date.now()<expires)return cached;
    pending??=refresh().finally(()=>{pending=null;});
    return pending;
  };
}

export function googleTranslation({ project, token, approved, transport = fetch }) {
  if (approved !== true || !/^[a-z0-9-]+$/.test(project) || typeof token !== 'function') {
    throw new Error('需要管理員核准及 Google Cloud 專案與伺服器端憑證');
  }
  return {
    async translate(text, target) {
      const url = 'https://translate.googleapis.com/v3/projects/' + project + '/locations/global:translateText';
      const response = await transport(url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [text], mimeType: 'text/plain', targetLanguageCode: ({'zh-Hant':'zh-TW','zh-Hans':'zh-CN'})[target] ?? target }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('翻譯服務暫時無法使用');
      const result = (await response.json()).translations?.[0]?.translatedText;
      if (typeof result !== 'string') throw new Error('翻譯服務回傳格式錯誤');
      return result;
    },
  };
}

function verifyMeta(raw, signature, secret) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(signature ?? '')) return false;
  const actual = Buffer.from(signature.slice(7), 'hex');
  const expected = createHmac('sha256', secret).update(raw).digest();
  return timingSafeEqual(actual, expected);
}

function metaEvents(payload, object) {
  if (payload?.object !== object || !Array.isArray(payload.entry)) return [];
  return payload.entry.flatMap(entry => (Array.isArray(entry?.messaging)?entry.messaging:[]).flatMap(event => {
    const m = event?.message;
    if (typeof m?.mid!=='string' || typeof event.sender?.id!=='string' || typeof event.recipient?.id!=='string') return [];
    return [{
      id: m.mid,
      account: entry.id,
      participant: m.is_echo ? event.recipient.id : event.sender.id,
      direction: m.is_echo ? 'echo' : 'in',
      time: event.timestamp ?? entry.time,
      text: typeof m.text === 'string' ? m.text : undefined,
      types: (Array.isArray(m.attachments)?m.attachments:[]).map(item => item?.type || 'unknown'),
    }];
  }));
}

function meta({ object, base, payload }) {
  return {
    verify: verifyMeta,
    parse: event => metaEvents(event, object),
    async sendText({ account, version, token, recipient, text }, transport = fetch) {
      if (!/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(account) || !token || !recipient || typeof text !== 'string') throw new Error('缺少平台所需的發送設定');
      try {
        const response = await transport(base + '/' + version + '/' + account + '/messages', {
          method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({recipient:{id:recipient}, message:{text}, ...payload}),
          signal:AbortSignal.timeout(10000),
        });
        if (response.status>=500 || response.status===408) return {state:'unknown'};
        if (!response.ok) return {state:'failed', code:response.status};
        const result=await response.json();
        return result.message_id ? {state:'accepted', id:result.message_id} : {state:'unknown'};
      } catch {
        return {state:'unknown'};
      }
    },
  };
}

export const connectors = {
  Instagram: meta({object:'instagram',base:'https://graph.instagram.com'}),
  InstagramUnified: meta({object:'instagram',base:'https://graph.facebook.com'}),
  Facebook: meta({object:'page',base:'https://graph.facebook.com',payload:{messaging_type:'RESPONSE'}}),
  TikTok: {
    async sendText({businessId,conversationId,token,text,approved=false},transport=fetch){
      if(!approved)return {state:'blocked',reason:'需要 TikTok Business Messaging 授權'};
      if(![businessId,conversationId,token].every(value=>typeof value==='string'&&value.trim()) ||
        typeof text!=='string' || !text.trim() || [...text].length>6000)
        throw new Error('TikTok 發送參數無效');
      try{
        const response=await transport('https://business-api.tiktok.com/open_api/v1.3/business/message/send/',{
          method:'POST',
          headers:{'Access-Token':token,'Content-Type':'application/json'},
          body:JSON.stringify({
            business_id:businessId,recipient_type:'CONVERSATION',recipient:conversationId,
            message_type:'TEXT',text:{body:text},
          }),
          signal:AbortSignal.timeout(10000),
        });
        if(response.status>=500)return {state:'unknown'};
        if(!response.ok)return {state:'failed',code:response.status};
        const result=await response.json();
        if(typeof result.code!=='number')return {state:'unknown'};
        if(result.code!==0)return {state:'failed',code:result.code};
        const id=result.data?.message?.message_id;
        return typeof id==='string'&&id?{state:'accepted',id}:{state:'unknown'};
      }catch{return {state:'unknown'};}
    },
  },
};

