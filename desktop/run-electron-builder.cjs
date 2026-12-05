// Kimi Work запускает Node через Electron: yargs тогда оставляет путь к CLI в argv.
// В обычном Node.js ветка не выполняется, поэтому сборка остаётся кроссплатформенной.
if (process.versions.electron && /run-electron-builder\.cjs$/i.test(process.argv[1] || '')) {
  process.argv.splice(1, 1);
}

require('electron-builder/cli.js');
