import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
await build({configFile:false,plugins:[react()],base:'./',resolve:{alias:[{find:/.*contexts\/StoreContext$/,replacement:resolve('qa/printing-office-store.tsx')},{find:/.*contexts\/AuthContext$/,replacement:resolve('qa/printing-office-auth.ts')}]},build:{outDir:'qa/test-results/printing-office-preview',emptyOutDir:false,rollupOptions:{input:'qa/printing-office-harness.html'}}});
