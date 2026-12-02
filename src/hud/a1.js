// A-1 전용 HUD. 지금은 자리만 있다. DOM 은 이 파일이 직접 만들어 #hud 안에 붙인다(index.html 은 건드리지 않는다).
export function mountA1(root) {
  void root;
  return {
    // 매 프레임: w 는 wod 상태. 이 모드가 아닐 때는 숨긴다
    update(w) {
      void w;
    },
    // 코어나 계층이 낸 사건 이름이 올 때마다
    event(name, w) {
      void name;
      void w;
    },
  };
}
