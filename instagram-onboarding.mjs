import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const graphOrigin='https://graph.facebook.com';
const version='v27.0';
export const instagramId=value=>typeof value==='string'&&/^\d{1,32}$/.test(value);
export const instagramHandle=value=>typeof value==='string'&&/^[a-z0-9._]{1,30}$/i.test(value);

export function unifiedInstagram({appId,secret,configId,redirect,transport=fetch}){
  async function graph(path,params={},token,method='GET'){
    const url=new URL('/'+version+'/'+path,graphOrigin);
    url.search=new URLSearchParams(params);
    const response=await transport(url.href,{method,headers:token?{Authorization:'Bearer '+token}:{},redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('Meta 拒絕 Instagram 授權請求');
    const result=await response.json();
    if(result.error)throw new Error('Meta 拒絕 Instagram 授權請求');
    return result;
  }
  return {
    authorizationUrl(state){
      const url=new URL('https://www.facebook.com/'+version+'/dialog/oauth');
      url.search=new URLSearchParams({client_id:appId,config_id:configId,redirect_uri:redirect,response_type:'code',override_default_response_type:'true',state});
      return url.href;
    },
    async authorize(code){
      const exchange=await graph('oauth/access_token',{client_id:appId,client_secret:secret,redirect_uri:redirect,code});
      const token=exchange.access_token;
      if(typeof token!=='string'||!token||token.length>8192)throw new Error('Meta 未提供有效權杖');
      const accounts=new Map();
      let after;
      for(let page=0;page<10;page++){
        const result=await graph('me/assigned_instagram_accounts',{fields:'id,username',limit:'100',...(after?{after}:{})},token);
        if(!Array.isArray(result.data))throw new Error('Meta 未提供可用的帳號列表');
        for(const row of result.data){
          if(!instagramId(row.id))continue;
          const username=instagramHandle(row.username)?row.username:(await graph(row.id,{fields:'username'},token)).username;
          if(instagramHandle(username))accounts.set(row.id,{id:row.id,username});
        }
        if(!result.paging?.next)break;
        const cursor=result.paging?.cursors?.after;
        if(typeof cursor!=='string'||cursor===after||page===9)throw new Error('Meta 帳號列表超出可處理範圍');
        after=cursor;
      }
      return {token,accounts:[...accounts.values()],expiresAt:Number.isFinite(exchange.expires_in)&&exchange.expires_in>0?Date.now()+exchange.expires_in*1000:null};
    },
    async subscribe(id,token){
      const result=await graph(id+'/subscribed_apps',{subscribed_fields:'messages'},token,'POST');
      if(result.success!==true)throw new Error('Meta 未確認訊息訂閱');
    },
  };
}

export function sealInstagramToken(token,key,account){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(account));
  const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
  return [iv,cipher.getAuthTag(),encrypted].map(part=>part.toString('base64url')).join('.');
}
export function openInstagramToken(value,key,account){
  try{
    const [iv,tag,encrypted]=value.split('.').map(part=>Buffer.from(part,'base64url'));
    const cipher=createDecipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(account));
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(encrypted),cipher.final()]).toString('utf8');
  }catch{return null;}
}
