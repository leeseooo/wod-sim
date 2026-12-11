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

export default defineConfig({
  build: { target: 'es2022' },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  plugins: [localGuardPlugin()],
});
