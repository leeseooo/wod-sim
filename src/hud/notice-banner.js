// 「알려 드려요」 띠. 새로고침 띠(hud/reload-banner.js)와 같은 모양(.rb)에 확인 단추만 달고, 누르면 사라진다.
// 시작할 때 깨진 저장을 되돌리거나 새로 시작했다는 안내처럼, 게임은 이미 돌고 있고 알리기만 하면 되는 글에 쓴다.
// showNoticeBanner(text) 는 같은 띠를 다시 부르면 글만 바꾼다.
let node = null;

export function showNoticeBanner(text) {
  if (!node || !node.isConnected) {
    node = document.createElement('div');
    node.className = 'rb rb-notice';
    node.setAttribute('role', 'status');
    const msg = document.createElement('span');
    msg.className = 'rb-text';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.tabIndex = -1; // 스페이스, Enter 가 단추를 누르지 않게(게임 키와 섞이지 않는다)
    btn.className = 'rb-btn';
    btn.textContent = '확인';
    btn.addEventListener('click', () => {
      node.remove();
      node = null;
    });
    node.append(msg, btn);
    document.body.append(node);
  }
  node.querySelector('.rb-text').textContent = text;
  return node;
}
