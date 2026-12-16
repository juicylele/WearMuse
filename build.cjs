const fs = require('node:fs');
const sources = ['model', 'insights', 'ui', 'import', 'gallery', 'main'].map(name =>
  fs.readFileSync('src/' + name + '.js', 'utf8')
);
fs.writeFileSync('main.js', sources.join('\n'));
