export const staff = [
  { id:'lin', name:'林予安', role:'子帳戶', color:'mint' },
  { id:'chen', name:'陳柏宇', role:'子帳戶', color:'blue' },
  { id:'wu', name:'吳佳穎', role:'子帳戶', color:'lilac' },
  { id:'hsu', name:'許庭瑜', role:'主帳戶', color:'sand' },
];
export const platforms = {
  Instagram: { icon:'ig', url:'https://www.instagram.com/direct/inbox/' },
  Facebook: { icon:'fb', url:'https://business.facebook.com/latest/inbox' },
  TikTok: { icon:'tt', url:'https://www.tiktok.com/messages' },
};
export const phrases = [
  ['Are you still available this Friday afternoon?', '這週五下午你還有空嗎？'],
  ['Could we visit the studio around 3 PM?', '我們可以在下午 3 點左右到工作室嗎？'],
  ['Thanks! I’ll check with my team and get back to you.', '謝謝！我會和團隊確認後再回覆你。'],
  ['Bonjour ! Est-ce que la livraison est possible samedi ?', '你好！請問可以在星期六送貨嗎？'],
  ['Hello! I’m interested in booking a session for two.', '你好！我想預約兩人的拍攝時段。'],
  ['Could you confirm the total is $120?', '可以確認總額是 $120 嗎？'],
  ['Hola, ¿todavía está disponible?', '你好，請問目前還有嗎？'],
];
export const replyExamples = [
  ['Hi Olivia! Happy to help. What day works best for you?', '嗨，Olivia！很樂意幫忙。你哪一天最方便？'],
  ['Friday works for me.', '我星期五可以。'],
  ['Yes, Friday at 3 PM works for us.', '可以，我們星期五下午 3 點有空。'],
  ['Thank you!', '謝謝！'],
  ['Hello', '你好'],
  ['Thanks', '謝謝'],
  ["You’re welcome.", '不客氣。'],
  ['How can I help you?', '我可以怎麼幫你？'],
];
export function seed() {
  const accounts = [
    ['Instagram','@studio_miami','邁阿密工作室','ready'],
    ['Facebook','Studio Miami','品牌粉絲專頁','ready'],
    ['TikTok','@studio.miami','短影音品牌帳號','ready'],
    ['Instagram','@studio_archive','舊品工作室','expired'],
    ['Facebook','Miami Atelier','活動粉絲專頁','ready'],
    ['Instagram','@miami_personal','品牌主理人','web'],
  ];
  for(let i=7;i<=50;i++){
    const platform=Object.keys(platforms)[(i-7)%3];
    accounts.push([platform,platform==='Facebook'?'Studio Miami '+i:'@studio_branch_'+i,'分店 '+i,'ready']);
  }
  const rows = [
    ['Olivia Bennett','1','mint','lin',0],
    ['Marcus Lee','2','blue',null,-1,'想請問下週還有可以預約的時段嗎？'],
    ['Sophie Martin','3','lilac','chen',3],
    ['Olivia Bennett','2','sand',null,4],
    ['Mia Chen','1','rose','lin',-1,'好的，謝謝你們！我等確認信。'],
    ['Noah Wilson','4','blue',null,5],
    ['Amelia Davis','5','lilac','chen',6],
    ['Lucas Wang','3','sand',null,-1,'請問有提供團體方案嗎？'],
    ['Isabella Kim','5','mint','lin',-1,'已經收到，謝謝！'],
  ];
  const now = new Date();
  now.setHours(10,42,0,0);
  const conversations = rows.map(([name,accountId,color,owner,phrase,custom],i)=>{
    const id=String(i+1);
    const at=now.getTime()-[0,24,47,81,130,180,250,330,480][i]*60000;
    const messages=i===0?[
      ...Array.from({length:18},(_,j)=>({ id:'older-'+j, direction:j%2?'out':'in', text:j%2?'好的，我們會再跟你確認。':'想了解工作室的拍攝方案。', at:at-(20-j)*86400000, ...(j%2?{by:'lin'}:{}) })),
      { id:'opening', direction:'in', text:phrases[4][0], translation:phrases[4][1], language:'zh-Hant', at:at-60*60000 },
      { id:'reply', direction:'out', text:replyExamples[0][0], translation:replyExamples[0][1], language:'zh-Hant', by:'lin', at:at-38*60000 },
    ]:[];
    messages.push({id:'latest-'+id,direction:'in',text:custom||phrases[phrase][0],at,...(phrase>=0?{translation:phrases[phrase][1],language:'zh-Hant'}:{})});
    return {id, name, accountId, color, owner, state:[4,8].includes(i)?'done':owner?'active':'new', version:1, at, messages, blocked:i===6?'已超出回覆時限':null};
  });
  conversations[2].messages.unshift({id:'video',direction:'in',type:'影片',at:conversations[2].at-60000});
  return {
    accounts:accounts.map(([platform,handle,alias,mode],i)=>({id:String(i+1),platform,handle,alias,mode})),
    conversations, drafts:{}, read:{lin:{'1':20,'5':1,'7':1,'8':1,'9':1}}, audit:[], events:{}, requests:{},
    language:'zh-Hant', large:false,
  };
}

