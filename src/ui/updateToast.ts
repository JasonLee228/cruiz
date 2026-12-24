declare const __BUILD_ID__: string; // vite.config.ts가 빌드할 때 넣는다

const CHECK_MS = 5 * 60 * 1000;

/**
 * 새 버전이 배포되면 새로고침을 안내한다. 5분마다, 그리고 탭으로 돌아올 때 확인한다.
 * '나중에'를 누르면 그다음 버전이 나올 때까지 다시 묻지 않는다.
 */
export function watchForUpdate(): void {
  const toast = document.getElementById('update-toast')!;
  let known = __BUILD_ID__;

  const check = async (): Promise<void> => {
    if (document.hidden) return;
    try {
      const res = await fetch('./version.json', { cache: 'no-store' });
      if (!res.ok) return;
      const { build } = await res.json();
      if (typeof build !== 'string' || build === known) return;
      known = build;
      toast.hidden = false;
    } catch { /* 오프라인이거나 파일이 없으면 다음 확인 때 다시 본다 */ }
  };

  document.getElementById('update-reload')!.addEventListener('click', () => location.reload());
  document.getElementById('update-later')!.addEventListener('click', () => { toast.hidden = true; });
  document.addEventListener('visibilitychange', () => void check());
  setInterval(() => void check(), CHECK_MS);
}
