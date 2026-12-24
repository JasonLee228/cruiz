import { defineConfig } from 'vite';

/** 빌드할 때마다 바뀌는 값. 코드와 version.json에 똑같이 넣어, 열려 있는 화면이 새 배포를 알아챈다 (src/ui/updateToast.ts). */
const buildId = String(Date.now());

// base: './' 로 두면 GitHub Pages 같은 하위 경로 정적 호스팅에서도 그대로 동작한다.
export default defineConfig({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  plugins: [{
    name: 'version-json',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: buildId }) });
    },
  }],
});
