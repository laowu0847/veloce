const {app,BrowserWindow,dialog,shell,session}=require('electron');
const {readFile}=require('node:fs/promises');
const path=require('node:path');

const production='https://veloce-inbox.onrender.com';
const origin=app.isPackaged?production:process.env.VELOCE_DESKTOP_ORIGIN||production;
const check=process.argv.includes('--check');
if(check && app.commandLine.hasSwitch('user-data-dir')){
  app.setPath('userData',app.commandLine.getSwitchValue('user-data-dir'));
}
const pages=['/','/login','/dashboard','/register','/invite'];
const files=new Map([
  ...pages.map(route=>[route,['index.html','text/html; charset=utf-8']]),
  ['/app.js',['app.js','text/javascript; charset=utf-8']],
  ['/i18n.js',['i18n.js','text/javascript; charset=utf-8']],
  ['/local-translation.mjs',['local-translation.mjs','text/javascript; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],
]);
const official=new Set([
  'https://www.instagram.com/direct/inbox/',
  'https://business.facebook.com/latest/inbox',
  'https://www.tiktok.com/messages',
]);

function configureSession(client){
  client.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  client.setPermissionCheckHandler(()=>false);
  client.protocol.handle(new URL(origin).protocol.slice(0,-1),async request=>{
    const url=new URL(request.url);
    if(url.origin!==origin)return new Response(null,{status:403});
    if(url.pathname.startsWith('/api/')){
      return client.fetch(request,{bypassCustomProtocolHandlers:true});
    }
    const asset=request.method==='GET'&&files.get(url.pathname);
    if(!asset)return new Response(null,{status:404});
    const [file,contentType]=asset;
    return new Response(await readFile(path.join(__dirname,'public',file)),{headers:{
      'Content-Type':contentType,
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options':'nosniff',
    }});
  });
}

function createWindow(client,{show=true}={}){
  const window=new BrowserWindow({
    width:1360,height:900,minWidth:380,minHeight:510,show,autoHideMenuBar:true,
    title:'Veloce｜社群收件匣',
    webPreferences:{session:client,nodeIntegration:false,contextIsolation:true,sandbox:true},
  });
  const sameOrigin=value=>{try{return new URL(value).origin===origin;}catch{return false;}};
  for(const event of ['will-navigate','will-redirect']){
    window.webContents.on(event,(e,url)=>{if(!sameOrigin(url))e.preventDefault();});
  }
  window.webContents.setWindowOpenHandler(({url})=>{
    if(official.has(url))void shell.openExternal(url);
    return {action:'deny'};
  });
  return window;
}

app.whenReady().then(async()=>{
  const client=session.fromPartition(check?'veloce-check':'persist:veloce-workspace');
  configureSession(client);
  const window=createWindow(client,{show:!check});
  try{
    await window.loadURL(origin+'/login');
    if(check){
      const bundled=await window.webContents.executeJavaScript(
        "fetch('/local-translation.mjs').then(res=>res.ok && res.headers.get('Content-Type').includes('javascript'))"
      );
      const connected=await window.webContents.executeJavaScript(
        "fetch('/api/auth',{signal:AbortSignal.timeout(45000)}).then(res=>res.json()).then(value=>value.mode==='local')"
      );
      app.exit(bundled&&connected?0:1);
    }
  }catch{
    if(check){app.exit(1);return;}
    dialog.showErrorBox('無法開啟 Veloce','請重新啟動程式後再試一次。');
  }
});
app.on('window-all-closed',()=>app.quit());
