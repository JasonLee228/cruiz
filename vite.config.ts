import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const ASSETS = 'public/assets/';
const hashes = Object.fromEntries(readdirSync(ASSETS, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => {
  const file = `${f.parentPath.replaceAll('\\', '/').replace(/\/$/, '')}/${f.name}`;
  return [file.slice(ASSETS.length), createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)];
}));

/** 빌드할 때마다 바뀌는 값. 코드와 version.json에 똑같이 넣어, 열려 있는 화면이 새 배포를 알아챈다 (src/ui/updateToast.ts). */
const buildId = String(Date.now());

// base: './' 로 두면 GitHub Pages 같은 하위 경로 정적 호스팅에서도 그대로 동작한다.
export default defineConfig({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(buildId), __ASSETS__: JSON.stringify(hashes) },
  plugins: [{
    name: 'version-json',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: buildId }) });
    },
  }],
});
