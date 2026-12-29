import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const workspace=createHash('sha256').update(resolve(fileURLToPath(new URL('.',import.meta.url)),'..').replace(/\\/g,'/').toLowerCase()).digest('hex');
const identity={name:'repomind-identity',configureServer(server){server.middlewares.use('/__repomind/identity',(req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({project:'RepoMind',workspace_id:workspace}));});}};
const proxy={'/api':{target:'http://127.0.0.1:8000',changeOrigin:true}};
export default defineConfig({plugins:[react(),identity],preview:{proxy},server:{host:'127.0.0.1',port:5173,strictPort:true,proxy}});
