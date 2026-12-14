const version='v27.0';
const apiOrigin='https://graph.facebook.com';
const integerId=value=>typeof value==='string'&&/^\d{3,32}$/.test(value);
const text=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';

export function validateInstagramAd(input,now=Date.now()){
  const name=text(input.name,100), message=text(input.message,1000);
  const countries=typeof input.countries==='string'?[...new Set(input.countries.toUpperCase().split(/[\s,]+/).filter(Boolean))]:[];
  const budget=input.budget, end=Date.parse(input.end);
  const hash=text(input.imageHash,64);
  const image=typeof input.image==='string'&&input.image.length<=5600000&&/^[A-Za-z0-9+/]+={0,2}$/.test(input.image)?input.image:'';
  if(input.standard!==true||!integerId(input.account)||!integerId(input.page)||!name||!message||!countries.length||countries.length>20||
    !countries.every(code=>/^[A-Z]{2}$/.test(code))||!Number.isSafeInteger(budget)||budget<100||budget>100000000||
    !Number.isFinite(end)||end<now+3600000||end>now+90*86400000||!(image||/^[a-f0-9]{32}$/i.test(hash)))return null;
  return {account:input.account,page:input.page,name,message,countries,budget,end:new Date(end).toISOString(),image,imageHash:hash};
}

export function metaInstagramAds(token,{transport=fetch}={}){
  async function query(path,fields,method='GET'){
    const url=new URL('/'+version+'/'+path,apiOrigin);
    const params=new URLSearchParams(Object.entries(fields).map(([k,v])=>[k,typeof v==='object'?JSON.stringify(v):String(v)]));
    if(method==='GET')url.search=params;
    let result;
    try{
      const response=await transport(url.href,{method,body:method==='POST'?params:undefined,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)});
      result=await response.json();
      if(response.status>=500)throw new Error('upstream');
      if(!response.ok||result.error){
        const code=Number(result.error?.code), subcode=Number(result.error?.error_subcode);
        throw Object.assign(new Error('Meta 拒絕請求'+(code?'（代碼 '+code+(subcode?' / '+subcode:'')+'）':'')),{status:422});
      }
    }catch(error){
      if(error.status===422)throw error;
      throw Object.assign(new Error('Meta 回應未確認，請先到廣告管理員核對'),{status:502});
    }
    return result;
  }
  const create=(path,fields)=>query(path,fields,'POST');
  const createdId=result=>{
    if(!integerId(result.id))throw Object.assign(new Error('Meta 未回傳物件編號，請先核對'),{status:502});
    return result.id;
  };
  return {
    async verify(input,ig){
      const [account,page]=await Promise.all([
        query('act_'+input.account,{fields:'account_status,currency'}),
        query(input.page,{fields:'instagram_business_account{id}'}),
      ]);
      if(account.account_status!==1||account.currency!=='USD')throw Object.assign(new Error('請使用啟用中的美元 Meta 廣告帳號'),{status:422});
      if(page.instagram_business_account?.id!==ig)throw Object.assign(new Error('Facebook 粉絲專頁與指定的 Instagram 帳號不符'),{status:422});
    },
    async createPaused(input,ig,handle,record){
      const account='act_'+input.account;
      let hash=input.imageHash;
      if(input.image){
        const response=await create(account+'/adimages',{bytes:input.image});
        hash=Object.values(response.images||{})[0]?.hash;
        if(!hash)throw Object.assign(new Error('Meta 未確認素材上傳'),{status:502});
      }
      const campaign=createdId(await create(account+'/campaigns',{
        name:input.name,objective:'OUTCOME_ENGAGEMENT',special_ad_categories:[],is_adset_budget_sharing_enabled:false,status:'PAUSED',
      }));
      await record('campaign',campaign);
      const adset=createdId(await create(account+'/adsets',{
        name:input.name,campaign_id:campaign,billing_event:'IMPRESSIONS',optimization_goal:'CONVERSATIONS',destination_type:'INSTAGRAM_DIRECT',
        promoted_object:{page_id:input.page},lifetime_budget:input.budget,start_time:new Date(Date.now()+5*60000).toISOString(),end_time:input.end,bid_strategy:'LOWEST_COST_WITHOUT_CAP',
        targeting:{geo_locations:{countries:input.countries},publisher_platforms:['instagram'],targeting_automation:{advantage_audience:0}},status:'PAUSED',
      }));
      await record('adset',adset);
      const creative=createdId(await create(account+'/adcreatives',{
        name:input.name,object_story_spec:{page_id:input.page,instagram_user_id:ig,link_data:{
          link:'https://ig.me/m/'+encodeURIComponent(handle.replace(/^@/,'')),image_hash:hash,message:input.message,
          call_to_action:{type:'INSTAGRAM_MESSAGE',value:{app_destination:'INSTAGRAM_DIRECT'}},
        }},
      }));
      await record('creative',creative);
      const ad=createdId(await create(account+'/ads',{name:input.name,adset_id:adset,creative:{creative_id:creative},status:'PAUSED'}));
      await record('ad',ad);
    },
    async status(ids){
      return query(ids.ad,{fields:'status,effective_status,ad_review_feedback'});
    },
    async verifyActivation(ad){
      const [campaign,adset,creativeAd]=await Promise.all([
        query(ad.ids.campaign,{fields:'status'}),
        query(ad.ids.adset,{fields:'lifetime_budget,end_time,destination_type,campaign_id'}),
        query(ad.ids.ad,{fields:'adset_id'}),
      ]);
      if(campaign.status!=='PAUSED'||adset.campaign_id!==ad.ids.campaign||creativeAd.adset_id!==ad.ids.adset||
        Number(adset.lifetime_budget)!==ad.budget||Date.parse(adset.end_time)!==Date.parse(ad.end)||adset.destination_type!=='INSTAGRAM_DIRECT'){
        throw Object.assign(new Error('Meta 的廣告設定與 Veloce 的紀錄不同，請先到廣告管理員核對'),{status:409});
      }
    },
    async setStatus(id,status){
      const result=await create(id,{status});
      if(result.success!==true)throw Object.assign(new Error('Meta 未確認狀態變更，請先核對'),{status:502});
    },
  };
}
