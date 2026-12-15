const fs = require('node:fs');
const model = fs.readFileSync('src/model.js', 'utf8');
const main = fs.readFileSync('src/main.js', 'utf8');
fs.writeFileSync('main.js', model + '\n' + main);
