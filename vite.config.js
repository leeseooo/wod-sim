import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const LOCAL_DIR = resolve(import.meta.dirname, 'local');
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// local/ 에는 실제 동네 위치와 음악 검색 키가 있다. --host 로 띄워도 루프백이 아닌 곳에는 내주지 않는다.
function isLocalPath(url = '') {
  let path;
  try {
    path = decodeURIComponent(url.split('?')[0]);
  } catch {
    return true;
  }
  return path.startsWith('/local/') || path.includes(`${LOCAL_DIR}/`) || path.endsWith(LOCAL_DIR);
}

function guardLocal(req, res, next) {
  if (isLocalPath(req.url) && !LOOPBACK.has(req.socket.remoteAddress)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }
  next();
}

function localGuardPlugin() {
  return {
    name: 'wod-sim-local-guard',
    configureServer(server) {
      server.middlewares.use(guardLocal);
    },
    configurePreviewServer(server) {
      server.middlewares.use(guardLocal);
    },
  };
}

// 앱이 실제로 부르는 곳만 연다. YouTube 플레이어 스크립트(youtube-player.js), 플레이어 iframe(youtube-nocookie),
// 음악 검색(music-model.js 의 googleapis). GLB 안 텍스처는 three.js 가 blob: 을 fetch 로 읽는다.
// 개발 서버는 HMR 이 인라인 스크립트와 웹소켓을 쓰므로 배포 빌드에만 넣는다.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com",
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com',
  "connect-src 'self' blob: data: https://www.googleapis.com",
  "img-src 'self' data: blob:",
  "style-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function cspPlugin() {
  return {
    name: 'wod-sim-csp',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig({
  build: { target: 'es2022' },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  plugins: [localGuardPlugin(), cspPlugin()],
});
