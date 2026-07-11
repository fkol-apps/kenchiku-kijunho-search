// e-Gov 法令API v2 の law_full_text(JSONツリー)を条文単位の配列に変換する
const fs = require('fs');

function textOf(node) {
  if (typeof node === 'string') return node;
  if (!node || !node.children) return '';
  // ルビは親文字のみ
  if (node.tag === 'Ruby') {
    return node.children.filter(c => typeof c === 'string').join('');
  }
  // Column(表形式の列)は全角空白で区切る
  let first = true;
  return node.children.map(c => {
    const sep = (typeof c !== 'string' && c.tag === 'Column' && !first) ? '　' : '';
    first = false;
    return sep + textOf(c);
  }).join('');
}

function findAll(node, tag, out = []) {
  if (typeof node === 'string' || !node) return out;
  if (node.tag === tag) out.push(node);
  (node.children || []).forEach(c => findAll(c, tag, out));
  return out;
}

function child(node, tag) {
  return (node.children || []).find(c => typeof c !== 'string' && c.tag === tag);
}
function childs(node, tag) {
  return (node.children || []).filter(c => typeof c !== 'string' && c.tag === tag);
}

// 表を「セル1|セル2」形式の行テキストに変換
function tableLines(tableStruct, out, indent) {
  for (const row of findAll(tableStruct, 'TableRow')) {
    const cells = childs(row, 'TableColumn').map(c => textOf(c).trim());
    out.push({ i: indent, t: '│' + cells.join(' ｜ '), tbl: 1 });
  }
}

function itemLines(item, out, indent) {
  const titleTag = item.tag + 'Title';       // ItemTitle / Subitem1Title ...
  const sentTag = item.tag + 'Sentence';
  const title = textOf(child(item, titleTag)).trim();
  const sent = textOf(child(item, sentTag)).trim();
  out.push({ i: indent, t: (title ? title + '　' : '') + sent });
  for (const ts of childs(item, 'TableStruct')) tableLines(ts, out, indent + 1);
  const subTag = item.tag === 'Item' ? 'Subitem1' : 'Subitem' + (parseInt(item.tag.replace('Subitem', '')) + 1);
  for (const sub of childs(item, subTag)) itemLines(sub, out, indent + 1);
}

function paragraphLines(para, out) {
  const numAttr = (para.attr && para.attr.Num) || '1';
  const pnum = textOf(child(para, 'ParagraphNum')).trim(); // ２ ３ など(1項は空)
  const sent = textOf(child(para, 'ParagraphSentence')).trim();
  out.push({ i: 0, t: (pnum ? pnum + '　' : '') + sent, p: numAttr });
  for (const ts of childs(para, 'TableStruct')) tableLines(ts, out, 1);
  for (const item of childs(para, 'Item')) itemLines(item, out, 1);
}

function convert(file, lawKey) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const law = d.law_full_text;
  const body = child(law, 'LawBody');
  const main = child(body, 'MainProvision');
  const articles = [];

  function walkUnit(node, path) {
    if (typeof node === 'string') return;
    if (['Chapter', 'Section', 'Subsection', 'Division'].includes(node.tag)) {
      const titleTag = node.tag + 'Title';
      const title = textOf(child(node, titleTag)).trim().replace(/\s+/g, ' ');
      const newPath = node.tag === 'Chapter' ? [title] : [...path, title];
      (node.children || []).forEach(c => walkUnit(c, newPath));
    } else if (node.tag === 'Article') {
      const num = (node.attr && node.attr.Num) || '';
      const caption = textOf(child(node, 'ArticleCaption')).trim();
      const title = textOf(child(node, 'ArticleTitle')).trim();
      const lines = [];
      for (const para of childs(node, 'Paragraph')) paragraphLines(para, lines);
      articles.push({ law: lawKey, n: num, t: title, c: caption, ch: path.join('　'), b: lines });
    } else {
      (node.children || []).forEach(c => walkUnit(c, path));
    }
  }
  (main.children || []).forEach(c => walkUnit(c, []));

  // 別表 (AppdxTable)
  for (const ap of findAll(body, 'AppdxTable')) {
    const title = textOf(child(ap, 'AppdxTableTitle')).trim();
    const related = textOf(child(ap, 'RelatedArticleNum')).trim();
    const lines = [];
    for (const ts of childs(ap, 'TableStruct')) tableLines(ts, lines, 0);
    for (const item of childs(ap, 'Item')) itemLines(item, lines, 0);
    if (lines.length) articles.push({ law: lawKey, n: 'appdx', t: title, c: related, ch: '別表', b: lines });
  }

  const info = d.law_info;
  const rev = d.revision_info || {};
  return { articles, num: info.law_num, updated: rev.amendment_promulgate_date || rev.updated || '' };
}

const act = convert('law_v2.json', 'act');
const ord = convert('sekourei_v2.json', 'ord');
const all = [...act.articles, ...ord.articles];
const meta = {
  act: { name: '建築基準法', num: act.num, updated: act.updated },
  ord: { name: '建築基準法施行令', num: ord.num, updated: ord.updated },
  fetched: '2026-07-11'
};
console.log('act articles:', act.articles.length, ' ord articles:', ord.articles.length);
const json = JSON.stringify({ meta, articles: all });
console.log('json size:', (json.length / 1024 / 1024).toFixed(2), 'MB');
fs.writeFileSync('lawdata.json', json);
// サンプル確認
const s = all.find(a => a.n === '20' && a.law === 'act');
console.log(JSON.stringify(s, null, 1).slice(0, 800));
