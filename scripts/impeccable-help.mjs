const commands = [
  ['polish', 'passada completa de refinamento antes de publicar'],
  ['critique', 'revisao de hierarquia, clareza e qualidade percebida'],
  ['audit', 'a11y, performance e responsividade'],
  ['layout', 'espacamento, ritmo e hierarquia'],
  ['typeset', 'tipografia e escala'],
  ['clarify', 'labels, mensagens e UX copy'],
  ['adapt', 'desktop, tablet e mobile'],
  ['optimize', 'performance visual e carregamento'],
  ['onboard', 'primeiro acesso, vazios e ativacao'],
];
console.log('Food Service SaaS + Impeccable + Codex');
console.log('1. Rode: npm run design:setup e npm run design:verify.');
console.log('2. No Codex, aprove /hooks.');
console.log('3. O comando de skill no Codex usa $impeccable.');
console.log('4. Para uma revisão completa, rode npm run design:context e use PROMPT_CODEX_IMPECCABLE_COMPLETO.txt no Codex.');
console.log('\nComandos disponiveis:');
for (const [name, description] of commands) console.log(`   - ${name}: ${description}`);
console.log('\nRequisito: Node >= 22.18.0.');
