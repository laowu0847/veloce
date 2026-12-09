import { readFileSync, writeFileSync } from 'node:fs';
import { newWorkspace, openNeonWorkspace, validateWorkspace } from '../workspace-store.mjs';

const [command, filename]=process.argv.slice(2);
if(!['import','export'].includes(command)||!filename||!process.env.DATABASE_URL){
  console.error('用法：設定 DATABASE_URL 後執行 node ops/neon-workspace.mjs import|export <檔案>');
  process.exit(2);
}
try{
  const incoming=command==='import'
    ?validateWorkspace(JSON.parse(readFileSync(filename,'utf8')))
    :null;
  const store=await openNeonWorkspace(process.env.DATABASE_URL,newWorkspace());
  if(incoming)await store.importIntoEmpty(incoming);
  else writeFileSync(filename,JSON.stringify(store.data),{flag:'wx',mode:0o600});
  console.log(incoming?'工作區已匯入 Neon':'Neon 工作區已匯出');
}catch(error){
  const message=error.message?.startsWith('Neon 工作區已有資料')
    ?error.message
    :'操作失敗。請檢查檔案、輸出路徑與 Neon 連線。';
  console.error(message);
  process.exitCode=1;
}

