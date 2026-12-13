const platforms=['Meta','TikTok'];
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
export const reportDay=at=>dayFormat.format(at);
const fresh=()=>({accounts:[],spend:[],labels:{},contacts:[],audit:[]});
const clean=value=>typeof value==='string'?value.trim().slice(0,100):'';
const money=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000000;
export function operations(db,visible,day){
  const data=db.operations??fresh();
  const accounts=db.accounts.filter(visible);
  const conversations=db.conversations.filter(c=>accounts.some(a=>a.id===c.accountId));
  const rows=[];
  const staff={};
  for(const c of conversations){
    const account=accounts.find(a=>a.id===c.accountId);
    const incoming=c.messages.filter(m=>m.direction==='in');
    if(!incoming.length)continue;
    const first=incoming.reduce((a,b)=>a.at<=b.at?a:b);
    const replies=c.messages.filter(m=>m.direction==='out'&&m.status==='accepted'&&m.at>=first.at);
    const reply=replies.reduce((a,b)=>!a||b.at<a.at?b:a,null);
    const label=data.labels[c.id];
    const messages=incoming.filter(m=>reportDay(m.at)===day).length;
    if(reportDay(first.at)!==day&&!messages)continue;
    const newChat=reportDay(first.at)===day;
    rows.push({id:c.id,name:c.name,platform:account.platform,messages,newChat,effective:newChat&&!!label?.effective,source:label?.source||'',campaign:label?.campaign||''});
    if(newChat&&reply?.by){
      const tally=staff[reply.by]??={count:0,total:0};
      tally.count++;
      tally.total+=reply.at-first.at;
    }
  }
  const daily=data.spend.filter(item=>item.day===day);
  const totals=data.accounts.map(account=>{
    const items=daily.filter(item=>item.account===account.id);
    const spend=items.reduce((sum,item)=>sum+item.spend,0);
    const weekAgo=new Date(Date.parse(day)-7*86400000).toISOString().slice(0,10);
    const prior=new Map();
    for(const item of data.spend){
      if(item.account===account.id&&item.day>=weekAgo&&item.day<day)prior.set(item.day,(prior.get(item.day)||0)+item.spend);
    }
    const baseline=[...prior.values()].reduce((sum,v)=>sum+v,0)/(prior.size||1);
    return {...account,spend,hasData:items.length>0,overBudget:account.budget>0&&spend>account.budget,anomaly:prior.size>=3&&baseline>0&&spend>2*baseline};
  });
  const creatives=[...daily].sort((a,b)=>b.results-a.results||a.spend-b.spend);
  return {day,rows,staff,accounts:totals,creatives,contacts:data.contacts,labels:data.labels,audit:data.audit.slice(-50).reverse()};
}

export function updateOperations(db,input,user,visible,check,id){
  const data=db.operations??=fresh();
  const {action}=input;
  if(action==='account'){
    const name=clean(input.name), externalId=clean(input.externalId);
    check(platforms.includes(input.platform)&&name&&/^\d{3,32}$/.test(externalId)&&money(input.budget),400,'廣告帳號或預算格式有誤');
    const existing=data.accounts.find(a=>a.platform===input.platform&&a.externalId===externalId);
    const values={name,budget:input.budget};
    if(existing)Object.assign(existing,values);
    else data.accounts.push({id,platform:input.platform,externalId,...values});
  }else if(action==='spend'){
    const creative=clean(input.creative);
    check(data.accounts.some(a=>a.id===input.account)&&isReportDay(input.day)&&creative&&money(input.spend)&&money(input.results),400,'成效資料格式有誤');
    const fields={account:input.account,day:input.day,creative};
    const row=data.spend.find(item=>Object.entries(fields).every(([key,value])=>item[key]===value));
    if(row)Object.assign(row,{spend:input.spend,results:input.results});
    else data.spend.push({...fields,spend:input.spend,results:input.results});
  }else if(action==='label'||action==='contact'){
    const own=id=>db.conversations.find(c=>c.id===id&&visible(db.accounts.find(a=>a.id===c.accountId)));
    check(own(input.conversation),404,'找不到對話');
    if(action==='label'){
      const source=clean(input.source), campaign=clean(input.campaign);
      check(typeof input.effective==='boolean',400,'請選擇有效對話狀態');
      check(!source||data.accounts.some(a=>a.id===source),400,'找不到廣告帳號');
      data.labels[input.conversation]={effective:input.effective,source,campaign};
    }else{
      check(own(input.other)&&input.other!==input.conversation,400,'請選擇另一則對話');
      const ids=[input.conversation,input.other].sort();
      const key=ids.join('/');
      data.contacts=data.contacts.filter(link=>link.key!==key);
      if(!input.remove)data.contacts.push({key,ids});
    }
  }else check(false,400,'找不到此操作');
  data.audit.push({at:Date.now(),by:user.id,action,ref:clean(input.conversation||input.externalId||input.creative)});
}
export const isReportDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;

const xml=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'})[c]);
export function reportWorkbook(report,names){
  const sources=new Set(report.accounts.filter(a=>a.hasData).map(a=>a.id));
  const cost=report.accounts.filter(a=>sources.has(a.id)).reduce((sum,a)=>sum+a.spend,0);
  const effective=report.rows.filter(r=>r.effective&&sources.has(r.source)).length;
  const sheets={
    '營運摘要':[['日期','新增私訊','新增對話','有效對話','平均取得成本 USD'],[report.day,report.rows.reduce((n,r)=>n+r.messages,0),report.rows.filter(r=>r.newChat).length,report.rows.filter(r=>r.effective).length,effective?cost/100/effective:'']],
    '私訊':[['平台','對話編號','私訊數','新增對話','有效對話','廣告來源','活動'],...report.rows.map(r=>[r.platform,r.id,r.messages,+r.newChat,+r.effective,report.accounts.find(a=>a.id===r.source)?.name,r.campaign])],
    '廣告':[['帳號','平台','花費 USD','預算上限 USD'],...report.accounts.map(a=>[a.name,a.platform,a.hasData?a.spend/100:'',a.budget/100])],
    '平台比較':[['平台','收到私訊','新增對話','有效對話'],...[...new Set(report.rows.map(r=>r.platform))].map(platform=>{
      const rows=report.rows.filter(row=>row.platform===platform);
      return [platform,rows.reduce((sum,row)=>sum+row.messages,0),rows.filter(row=>row.newChat).length,rows.filter(row=>row.effective).length];
    })],
    '員工回覆':[['員工','已回覆新對話','平均首次回覆分鐘'],...Object.entries(report.staff).map(([id,v])=>[names[id]||id,v.count,Math.round(v.total/v.count/60000)])],
  };
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
    Object.entries(sheets).map(([name,rows])=>'<Worksheet ss:Name="'+xml(name)+'"><Table>'+rows.map(row=>'<Row>'+row.map(value=>'<Cell><Data ss:Type="'+(typeof value==='number'?'Number':'String')+'">'+xml(value)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet>').join('')+'</Workbook>';
}
