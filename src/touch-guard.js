// 더블탭/핀치 확대 방지 (iOS Safari 는 user-scalable=no 를 무시하므로 JS 로도 막는다)
const opts = { passive: false };
const stop = (e) => e.preventDefault();
document.addEventListener("dblclick", stop, opts);
document.addEventListener("gesturestart", stop, opts);
document.addEventListener("gesturechange", stop, opts);
let lastTouchEnd = 0;
document.addEventListener("touchend", (e) => {
  const now = Date.now();
  // 버튼/입력칸은 막지 않는다: 빠르게 연달아 누른 두 번째 탭의 click 까지 사라지기 때문.
  // (이 요소들은 CSS touch-action: manipulation 으로 이미 확대가 막혀 있다)
  if (now - lastTouchEnd < 350 && !e.target.closest("button, input, textarea, a, label")) e.preventDefault();
  lastTouchEnd = now;
}, opts);
if (new URLSearchParams(location.search).has("touch") || matchMedia("(pointer: coarse)").matches) {
  document.documentElement.classList.add("touch");
}
