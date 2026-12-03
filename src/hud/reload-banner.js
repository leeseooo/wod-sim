// 「새로고침해 주세요」 띠. 저장이 바뀌어서 이 탭의 메모리 상태가 낡았을 때, 조용히 멈추지 않게 위에 띄운다.
// showReloadBanner(text) 는 같은 띠를 다시 부르면 글만 바꾼다. 띠의 단추를 누르면 새로고침한다.
let node = null;

export function showReloadBanner(text) {
  if (!node) {
    node = document.createElement('div');
    node.className = 'rb';
    node.setAttribute('role', 'alert');
    const msg = document.createElement('span');
    msg.className = 'rb-text';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rb-btn';
    btn.textContent = '새로고침';
    btn.addEventListener('click', () => window.location.reload());
    node.append(msg, btn);
    document.body.append(node);
  }
  node.querySelector('.rb-text').textContent = text;
  return node;
}
