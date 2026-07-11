// 法令データを e-Gov 法令API から取り直して 建築基準法検索.html を再生成する
// 使い方:  cd このフォルダ  →  node update.js
const fs = require('fs');
const { execSync } = require('child_process');

const LAWS = [
  { id: '325AC0000000201', file: 'law_v2.json' },      // 建築基準法
  { id: '325CO0000000338', file: 'sekourei_v2.json' }   // 建築基準法施行令
];

async function main() {
  for (const l of LAWS) {
    const res = await fetch('https://laws.e-gov.go.jp/api/2/law_data/' + l.id);
    if (!res.ok) throw new Error('ダウンロード失敗: ' + l.id + ' ' + res.status);
    fs.writeFileSync(__dirname + '/' + l.file, await res.text());
    console.log('取得OK:', l.id);
  }
  // convert.js の fetched 日付を今日に更新
  const today = new Date().toISOString().slice(0, 10);
  let conv = fs.readFileSync(__dirname + '/convert.js', 'utf8');
  conv = conv.replace(/fetched: '\d{4}-\d{2}-\d{2}'/, "fetched: '" + today + "'");
  fs.writeFileSync(__dirname + '/convert.js', conv);

  execSync('node convert.js', { cwd: __dirname, stdio: 'inherit' });

  const tpl = fs.readFileSync(__dirname + '/app_template.html', 'utf8');
  const data = fs.readFileSync(__dirname + '/lawdata.json', 'utf8').replace(/<\//g, '<\\/');
  const html = tpl.replace('__LAWDATA__', () => data);
  fs.writeFileSync(__dirname + '/../建築基準法検索.html', html);
  fs.writeFileSync(__dirname + '/../index.html', html);
  console.log('建築基準法検索.html / index.html を再生成しました（' + today + '）');
}
main().catch(e => { console.error(e); process.exit(1); });
