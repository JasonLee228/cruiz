declare const __ASSETS__: Record<string, string>; // vite.config.ts가 넣는 파일별 내용 해시

/** public/assets 파일의 주소. 내용이 바뀌면 주소도 바뀌므로 브라우저가 1년 동안 다시 묻지 않고 쓴다 (vercel.json). */
export const asset = (path: string): string => `${import.meta.env.BASE_URL}assets/${path}?v=${__ASSETS__[path]}`;
