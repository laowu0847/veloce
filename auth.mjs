import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const normalize = value => typeof value==='string'?value.trim().toLowerCase():'';
const codeHash = value => digest(typeof value==='string'?value.trim():'');
const invalid = (condition,status,message) => {
  if(condition)throw Object.assign(new Error(message),{status});
};
const validEmail = email => email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const options = {N:32768,r:8,p:1,maxmem:64*1024*1024};

export function publicMember(member, includeStatus=false) {
  const {id,name,role,color}=member;
  return includeStatus?{id,name,role,color,email:member.email,disabled:!!member.disabled}:{id,name,role,color};
}

async function makeMember(values,role){
  const email=normalize(values.email);
  const name=typeof values.name==='string'?values.name.trim():'';
  const {password}=values;
  invalid(!validEmail(email)||!name||name.length>64,400,'請輸入有效的名稱與電子郵件');
  invalid(typeof password!=='string'||password.length<12||password.length>128,400,'密碼須為 12 至 128 個字元');
  const salt=randomBytes(16).toString('hex');
  const hash=(await derive(password,salt,64,options)).toString('hex');
  return {id:randomUUID(),email,name,role,color:role==='主帳戶'?'sand':'mint',salt,hash,disabled:false};
}

export function accountAuth(db) {
  const attempts=new Map();
  function limit(key,max=8,windowMs=10*60*1000){
    const now=Date.now();
    for(const [id,record] of attempts)if(record.until<=now)attempts.delete(id);
    const record=attempts.get(key)??{until:now+windowMs,count:0};
    invalid(record.count>=max,429,'嘗試次數過多，請稍後再試');
    record.count++;
    attempts.set(key,record);
  }
  return {
    async setup(values){
      invalid(db.members.length>0,409,'主帳戶已建立');
      limit('setup',12);
      const member=await makeMember(values,'主帳戶');
      invalid(db.members.length>0,409,'主帳戶已建立');
      db.members.push(member);
      return member;
    },
    async login(values){
      const email=normalize(values.email);
      const password=typeof values.password==='string'?values.password:'';
      limit('login:total',40);
      limit('login:'+email);
      invalid(password.length>128,401,'登入資料有誤或帳戶已停用');
      const member=db.members.find(item=>item.email===email);
      const dummy='0'.repeat(128);
      const hash=await derive(password,member?.salt??'0'.repeat(32),64,options);
      const matches=timingSafeEqual(hash,Buffer.from(member?.hash??dummy,'hex'));
      invalid(!matches||!member||member.disabled,401,'登入資料有誤或帳戶已停用');
      attempts.delete('login:'+email);
      const total=attempts.get('login:total');
      if(total)total.count--;
      return member;
    },
    invite(value){
      const email=normalize(value);
      invalid(!validEmail(email),400,'請輸入有效的電子郵件');
      invalid(db.members.some(item=>item.email===email),409,'此電子郵件已建立帳戶');
      const code=randomBytes(18).toString('base64url');
      const invite={id:randomUUID(),email,hash:codeHash(code),expires:Date.now()+24*60*60*1000};
      db.invites=db.invites.filter(item=>item.email!==email && item.expires>Date.now());
      db.invites.push(invite);
      return {code,email,expires:invite.expires};
    },
    async accept(values){
      limit('accept',16);
      const email=normalize(values.email);
      const hash=codeHash(values.code);
      const valid=()=>db.invites.some(item=>item.email===email&&item.hash===hash&&item.expires>Date.now()) && !db.members.some(item=>item.email===email);
      invalid(!valid(),400,'邀請碼無效或已失效');
      const member=await makeMember(values,'子帳戶');
      invalid(!valid(),400,'邀請碼無效或已失效');
      db.invites=db.invites.filter(item=>item.hash!==hash);
      db.members.push(member);
      return member;
    },
  };
}

