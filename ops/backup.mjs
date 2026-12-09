import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [operation, source, destination]=process.argv.slice(2);
if(!['backup','restore'].includes(operation)||!source||!destination){
  console.error('用法：node ops/backup.mjs backup|restore <來源 JSON> <目的 JSON>');
  process.exit(2);
}

try{
  const sourcePath=resolve(source);
  const destinationPath=resolve(destination);
  const snapshot=readFileSync(sourcePath,'utf8');
  const value=JSON.parse(snapshot);
  const isWorkspace=Array.isArray(value.members)&&Array.isArray(value.invites)
    &&Array.isArray(value.accounts)&&Array.isArray(value.conversations);
  if(!isWorkspace)throw new Error('來源不是 Veloce 工作區資料');
  writeFileSync(destinationPath,snapshot,{flag:'wx',mode:0o600});
  process.stdout.write((operation==='backup'?'備份已建立':'工作區資料已還原')+'：'+destinationPath+'\n');
}catch(error){
  console.error(error.code==='EEXIST'?'目的檔已存在，請選擇新檔名或先保留現有檔案。':error.code||error.message);
  process.exit(1);
}

