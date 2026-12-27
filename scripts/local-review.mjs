// Offline release review. Only read tracked repository files. Never emit source
// lines, Git messages, form inputs, log contents, environment or credentials.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const root = new URL('../', import.meta.url);
const git = (...args) => execFileSync('git',args,{cwd:root, encoding:'utf8',stdio:['ignore','pipe','pipe']});
const tracked = () => git('ls-files','-z','--','app','components','lib','public','ops/silk-19').split('\0').filter(Boolean);
const code = /\.(?:tsx?|m?js|css)$/;
const browser = /^(?:app|components|lib)\//;
const protectedName = /(?:^|\/)\.|(?:^|\/)(?:credentials|secrets?|id_rsa)(?:[./]|$)/i;
const deployed = file => !protectedName.test(file) && code.test(file) &&
  (browser.test(file) || /^ops\/silk-19\/(?:build-assets\.mjs|cc-release\.js|consumer\.js|guard\.js)$/.test(file)
   || /^public\/cc-(?:header|interface|strip|hero|scene|nav|price)-(?:17|19)\./.test(file));
const flags = [
  ['sample-copy', /\b(?:lorem ipsum|insert text here|replace this text)\b/i],
  ['debug-output', /\bconsole\.(?:debug|log)\s*\(/],
  ['retired-asset', /(?:cairo-shopping-(?:family|hero)|cc-walk-frame-17-2)\S*?\.(?:webp|png)/],
];
const media = /^public\/.+\.(?:webp|png|svg|jpg|ico|woff2?|ttf|otf|mjs|css)$/i;
const prompts = {
  changes: 'راجع الفرق المحلي مقابل آخر إصدار. لخّص السلوك الذي تغيّر وما تثبته الاختبارات وما ينقص. لا تنسخ قيم الإعدادات أو بيانات الأشخاص.',
  assets: 'راجع المراجع المباشرة ومسارات التوافق والأسماء المركبة قبل اقتراح إزالة أصل. افحص بداية التحميل والتحديث وتغيير اللغة. لا تحذف الملفات تلقائيًا.',
  access: 'راجع في بيئة معزولة أدوار الحسابات على كل مسار. ميّز بين حدود الخادم ومهلة الواجهة واختبر الرفض قبل أي كتابة.',
  performance: 'قارِن عينات journey-report من نفس المقاس. افصل زمن العرض وحجم الاستجابة وعدد القراءات. نبّه للعينات غير المكتملة أو التجريبية.',
};
export function inspectText(text) {
  return flags.flatMap(([label,rule]) => rule.test(text) ? [label] : []);
}
export function review() {
  const files = tracked().filter(f=>!protectedName.test(f));
  const source=files.filter(deployed);
  const issues=[], routes=[], names=[], groups=new Map();
  for(const file of source){
    const text=readFileSync(new URL(file,root),'utf8');
    names.push(text);
    if (browser.test(file)) for (const kind of inspectText(text)) issues.push({file,kind});
    if (/^app\/api\/.*\/route\.ts$/.test(file)) {
      const methods=[...text.matchAll(/export (?:async )?function (GET|POST|PATCH|PUT|DELETE)\b/g)].map(m=>m[1]);
      routes.push({file,methods});
    }
  }
  const refs=names.join('\n');
  const assets=files.filter(f=>media.test(f));
  let bytes=0;
  const indirect=[];
  for(const file of assets){
    const data=readFileSync(new URL(file,root));
    bytes+=data.length;
    const digest=createHash('sha256').update(data).digest('hex');
    const group=groups.get(digest)??[];
    group.push(file);
    groups.set(digest,group);
    if (!refs.includes(file.slice(file.lastIndexOf('/')+1))) indirect.push(file);
  }
  return {commit:git('rev-parse','--short','HEAD').trim(), codeFiles:source.length, issues, routes,
    assets:{count:assets.length,bytes,duplicates:[...groups.values()].filter(g=>g.length>1),
      noLiteralReference:indirect}, prompts};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const option=process.argv[2]??'--json';
  if (option==='--prompts') console.log(JSON.stringify(prompts,null,2));
  else if (option==='--json'||option==='--check'){
    const result=review();
    if(option==='--json') console.log(JSON.stringify(result,null,2));
    else {
      console.log(JSON.stringify({codeFiles:result.codeFiles,issues:result.issues,assets:result.assets.count,apiFiles:result.routes.length}));
      if(result.issues.length)process.exitCode=1;
    }
  } else throw Error('Expected --json, --check or --prompts');
}
