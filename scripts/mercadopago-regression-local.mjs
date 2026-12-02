import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
// Native PostgreSQL concurrency tests require an explicitly isolated runtime.
// Keep that separately required environment visible rather than silently claiming it ran.
const files=readdirSync('scripts').filter(name=>/^mercadopago-.*test\.mjs$/.test(name)&&!name.includes('-postgres-test')).map(name=>`scripts/${name}`);
const result=spawnSync(process.execPath,['--test',...files],{stdio:'inherit'});
process.exitCode=result.status??1;
