// 개발 서버(Vite)는 소스 파일이 바뀌면 열린 페이지를 모두 새로고침한다(HMR full-reload).
// E2E 가 도는 중에 파일이 바뀌면 시험이 모르는 새로고침이 끼어 window.__wodSim 이 잠깐 사라지고,
// 엉뚱한 줄에서 "Cannot read properties of undefined" 로 실패한다. STEP 27 에서 save-file-e2e 의 간헐 실패가
// 이것이었다(실패 시각이 Vite 로그의 page reload 시각과 초 단위로 같았다).
//
// 이 도우미는 Vite 의 HMR 소켓을 가운데서 받아 서버가 보내는 새로고침(full-reload)과 모듈 교체(update) 알림만 버린다.
// 다른 메시지(connected, ping 등)는 그대로 넘긴다. 시험이 스스로 하는 이동(goto, reload)은 막지 않으므로,
// 도는 중에 코드가 바뀌었다면 그 뒤로 여는 페이지는 새 코드다. 그래서 버린 알림을 세어 두었다가 끝에 알린다.
// 배포 빌드(vite preview)에는 HMR 소켓이 없어서 아무 일도 하지 않는다.

const DROP = new Set(['full-reload', 'update']);

function typeOf(message) {
  if (typeof message !== 'string') return null;
  try {
    return JSON.parse(message)?.type ?? null;
  } catch {
    return null;
  }
}

// context: Playwright BrowserContext. 돌려주는 값의 held() 는 지금까지 버린 알림 목록이다.
export async function holdDevReloads(context) {
  const held = [];
  await context.routeWebSocket(/^wss?:\/\/[^/]+\/(\?|$)/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((message) => {
      const type = typeOf(message);
      if (DROP.has(type)) {
        held.push(type);
        return;
      }
      ws.send(message);
    });
    ws.onMessage((message) => server.send(message));
  });
  return {
    held: () => [...held],
    // 결과 줄 끝에 붙일 안내(버린 것이 없으면 '')
    note: () =>
      held.length
        ? `참고: 도는 중에 소스가 바뀌어 개발 서버의 새로고침 알림 ${held.length}건을 막았다(그 뒤로 연 페이지는 새 코드다)`
        : '',
  };
}
