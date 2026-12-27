import {chromium,expect} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import {existsSync,openSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve('..'), python=resolve(root,'.venv/Scripts/python.exe');
const browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage();
const label=page.locator('.backend-status-top strong');
try {
 await page.goto('http://127.0.0.1:5173/dashboard');
 await expect(label).toHaveText('FastAPI Connected',{timeout:15000});
 const stop=spawnSync(python,['scripts/local.py','stop'],{cwd:root,encoding:'utf8',windowsHide:true});
 if(stop.status!==0) throw new Error('Owned-instance stop failed');
 for(let i=0;i<80&&existsSync(resolve(root,'storage/local-processes.json'));i++) await new Promise(r=>setTimeout(r,250));
 if(existsSync(resolve(root,'storage/local-processes.json'))) throw new Error('Shutdown did not finish');
 await page.getByRole('button',{name:'Retry Connection',exact:true}).click();
 await expect(label).toHaveText('FastAPI Offline',{timeout:15000});
 const logfile=openSync(resolve(root,'logs/recovery-launcher.log'),'a');
 const child=spawn(python,['scripts/local.py','serve'],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',logfile,logfile]});
 child.unref();
 // Recovery is automatic: no second click and no page reload.
 await expect(label).toHaveText('FastAPI Connected',{timeout:60000});
 const result={status:'PASS',initial_online:true,real_backend_stopped:true,offline_observed:true,backend_restarted:true,automatic_online_without_reload:true,services_left_running:true};
 writeFileSync(resolve(root,'docs/API_RESTART_RECOVERY.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result,null,2));
} finally {await browser.close();}
