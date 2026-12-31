import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const require = createRequire(process.env.VW_TEST_DEPENDENCY_ROOT
  ? resolve(process.env.VW_TEST_DEPENDENCY_ROOT,'package.json')
  : import.meta.url);
const ts=require('typescript');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const icons=require('lucide-react');
const source = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
function load(path) {
  const compiled = ts.transpileModule(source(path), {
    fileName:path, reportDiagnostics:true,
    compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  });
  assert.equal(compiled.diagnostics?.length ?? 0,0,path);
  const module={exports:{}};
  new Function('require','exports','module',compiled.outputText)(require,module.exports,module);
  return module.exports;
}

const {operationIcon}=load('src/components/admin/operationIcons.ts');
for(const [route,icon] of [
  ['/admin/pedidos?queue=payment',icons.WalletCards],
  ['/admin/pedidos?queue=scheduled',icons.CalendarDays],
  ['/admin/pedidos?queue=fulfillment',icons.Truck],
  ['/admin/pedidos',icons.ShoppingBag],
  ['/admin/estoque',icons.Package],
  ['/admin/operacao?tab=clients',icons.UserRound],
  ['/admin/fitness',icons.Dumbbell],
  ['/admin/modulos?tab=rentals',icons.CalendarDays],
  ['/admin/configuracoes',icons.Settings],
]) assert.equal(operationIcon(route),icon,route);

const {CompactActions}=load('src/components/admin/CompactActions.tsx');
const markup=renderToStaticMarkup(React.createElement(CompactActions,{label:'Mais opções de produto'},React.createElement('button',null,'Excluir')));
assert.match(markup,/<div class="vw-compact-actions">/);
const trigger=markup.match(/<button\b[^>]*>/)?.[0] || '';
assert.match(trigger,/aria-expanded="false"/);
assert.match(trigger,/aria-label="Mais opções de produto"/);
assert.doesNotMatch(markup,/<button>Excluir<\/button>|\bis-open\b/);

for(const layout of ['AdminLayout','MasterLayout']){
  const content=source('src/layouts/'+layout+'.tsx');
  assert.ok(content.includes('vw-rapid-admin'),layout);
  assert.ok(content.includes('admin-mobile-rapid.css'),layout);
}
console.log('OK: ícones operacionais, detalhes acessíveis e escopo dos layouts administrativos.');

