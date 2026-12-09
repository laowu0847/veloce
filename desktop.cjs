const { app, BrowserWindow, dialog, shell } = require('electron');
const port = process.env.DEMO_PORT || '4173';
if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Error('連接埠無效');
const origin = 'http://127.0.0.1:' + port;
const official = new Set([
  'https://www.instagram.com/direct/inbox/',
  'https://business.facebook.com/latest/inbox',
  'https://www.tiktok.com/messages',
]);
function createWindow() {
  const window = new BrowserWindow({
    width: 1360, height: 900, minWidth: 380, minHeight: 510, autoHideMenuBar: true,
    title: 'Veloce｜社群收件匣',
    webPreferences: { nodeIntegration:false, contextIsolation:true, sandbox:true, partition:'persist:social-inbox-demo' },
  });
  const sameOrigin = value => { try { return new URL(value).origin === origin; } catch { return false; } };
  for (const event of ['will-navigate', 'will-redirect']) {
    window.webContents.on(event, (e,url)=>{ if(!sameOrigin(url)) e.preventDefault(); });
  }
  window.webContents.setWindowOpenHandler(({url})=>{
    if(official.has(url)) void shell.openExternal(url);
    return {action:'deny'};
  });
  window.webContents.session.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
  window.loadURL(origin).catch(()=>dialog.showErrorBox('無法連線','請先執行 node server.mjs，再重新開啟桌面版。'));
}
app.whenReady().then(createWindow);
app.on('window-all-closed',()=>app.quit());

