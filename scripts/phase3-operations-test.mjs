import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = (filePath) =>
  ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;

const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;

const themeUrl = moduleUrl(compile('src/utils/storeVisualTheme.ts'));
const segmentUrl = moduleUrl(compile('src/segments/businessSegments.ts').replace('../utils/storeVisualTheme', themeUrl));
const playbooksUrl = moduleUrl(compile('src/segments/segmentPlaybooks.ts'));

const { BUSINESS_SEGMENTS } = await import(segmentUrl);
const { SEGMENT_PLAYBOOKS, getSegmentPlaybook } = await import(playbooksUrl);

assert.equal(BUSINESS_SEGMENTS.length, 11);

for (const segment of BUSINESS_SEGMENTS) {
  const playbook = getSegmentPlaybook(segment.id);
  assert.ok(SEGMENT_PLAYBOOKS[segment.id], `Playbook ausente para ${segment.id}`);
  assert.ok(playbook.dailyFocusTitle.trim().length > 5, `dailyFocusTitle inválido em ${segment.id}`);
  assert.equal(playbook.quickActions.length, 3, `quickActions != 3 em ${segment.id}`);
  assert.equal(playbook.dailyChecklist.length, 3, `dailyChecklist != 3 em ${segment.id}`);
  assert.equal(playbook.aiSuggestions.length, 3, `aiSuggestions != 3 em ${segment.id}`);
  assert.equal(playbook.mobileDock.length, 4, `mobileDock != 4 em ${segment.id}`);

  for (const action of playbook.quickActions) {
    assert.ok(action.to.startsWith('/admin'), `Rota inválida em quickActions de ${segment.id}: ${action.to}`);
    assert.ok(action.label.trim().length > 0 && action.hint.trim().length > 0);
  }
  for (const item of playbook.mobileDock) {
    assert.ok(item.to.startsWith('/admin'), `Rota inválida em mobileDock de ${segment.id}: ${item.to}`);
    assert.ok(item.label.trim().length > 0);
  }
}

console.log('OK phase3-operations: todos os 11 ramos possuem playbook operacional, sugestões de IA e atalhos mobile válidos.');
