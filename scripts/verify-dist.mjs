// 배포 빌드(dist/)에 local/ 의 동네 데이터나 음악 검색 키가 섞였는지 본다. 하나라도 걸리면 실패로 끝난다.
// 사용: node scripts/verify-dist.mjs [폴더]   (npm run build 가 vite build 뒤에 부른다)
// 걸린 줄의 내용은 찍지 않는다(키를 로그에 남기지 않으려고). 파일 이름과 걸린 규칙만 알린다.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';

const dist = resolve(process.argv[2] ?? 'dist');

// local/ 에 두는 파일 이름(scripts/build-town-data.mjs, src/world/real/load.js, src/music/music-search.js).
const LOCAL_NAMES = ['town-data', 'music.config', 'osm-raw', 'town-map'];
const RULES = [
  ...LOCAL_NAMES.map((name) => ({
    name: `local 파일 이름 ${name}`,
    re: new RegExp(name.replace('.', '\\.')),
  })),
  { name: 'local/ 경로', re: /(^|[^\w])local\// },
  { name: 'Google API 키(AIza)', re: /AIza[0-9A-Za-z_-]{20,}/ },
  // 오류 문구 표(music-model.js 의 apiKey: `검색 키가...`)는 넘기고, 키처럼 생긴 값만 잡는다.
  { name: '값이 든 apiKey', re: /["']?apiKey["']?\s*:\s*["'`][0-9A-Za-z_-]{20,}["'`]/ },
];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

if (!existsSync(dist)) {
  console.error(`verify-dist: ${dist} 가 없다. 먼저 vite build 를 돌린다.`);
  process.exit(1);
}

const hits = [];
for (const file of walk(dist)) {
  const rel = relative(dist, file);
  for (const name of LOCAL_NAMES) if (rel.includes(name)) hits.push(`${rel}: 파일 이름에 ${name}`);
  if (/\.(glb|webp|png|jpg|jpeg|ktx2|bin)$/i.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const rule of RULES) if (rule.re.test(text)) hits.push(`${rel}: ${rule.name}`);
}

if (hits.length) {
  console.error(
    `verify-dist: 실패. dist/ 에 local 데이터나 키로 보이는 것이 ${hits.length}건 있다.`,
  );
  for (const h of hits) console.error(`  - ${h}`);
  process.exit(1);
}
console.log(`verify-dist: 통과. ${dist} 에 local 데이터와 키가 없다.`);
