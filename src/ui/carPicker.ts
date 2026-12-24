import { DRIVETRAINS } from '../car/gearbox';
import { CARS, getSpec, type CarSpec } from '../car/models';

const CAR_KEY = 'cruiz.car';

export function loadCarId(): string | null {
  try { return localStorage.getItem(CAR_KEY); } catch { return null; }
}

/** 차의 옆모습 윤곽. 3D 모델과 같은 치수(m)로 그려 차종마다 실루엣이 다르다. 앞이 왼쪽. */
function silhouette({ body, cabin, wheel }: CarSpec): string {
  const line = cabin.line;
  const [c0, c1] = [line[0], line[line.length - 1]];
  const low = body.bottom + 0.06;
  const over = [
    ...body.top.filter(([z]) => z > body.front + 0.12 && z < c0[0] - 0.05),
    ...line,
    ...body.top.filter(([z]) => z > c1[0] + 0.05 && z < body.rear - 0.08),
  ];
  const hood = body.top[0][1], deck = body.top[body.top.length - 1][1];
  const pts: [number, number][] = [[body.front + 0.06, low], [body.front, (low + hood) / 2], [body.front + 0.05, hood - 0.05], ...over, [body.rear - 0.03, deck - 0.04], [body.rear, (low + deck) / 2], [body.rear - 0.08, low]];
  const at = ([z, y]: [number, number]): string => `${z.toFixed(2)} ${(2 - y).toFixed(2)}`;
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${at(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${at(pts[i])} ${at(mid(pts[i], pts[i + 1]))}`;
  d += `L${at(pts[pts.length - 1])}`;
  for (const a of [...body.axles].reverse()) d += `L${at([a + body.arch, low])}A${body.arch} ${body.arch} 0 0 0 ${at([a - body.arch, low])}`;
  const wheels = body.axles.map((a) => `<circle cx="${a}" cy="${2 - wheel.r}" r="${wheel.r - 0.03}"/><circle class="hub" cx="${a}" cy="${2 - wheel.r}" r="${wheel.rim * 0.62}"/>`).join('');
  return `<svg viewBox="-2.4 0 4.8 2.02" aria-hidden="true"><path d="${d}Z"/>${wheels}</svg>`;
}

/**
 * 차종 선택 UI. 시작 화면과 주행 중 패널처럼 여러 곳에 같은 버튼을 채우고,
 * 어느 곳에서 고르든 선택 상태를 함께 맞춘 뒤 onChange를 부른다.
 */
export function mountCarPicker(containers: HTMLElement[], onChange: (spec: CarSpec) => void): { current: () => CarSpec; next: () => void } {
  let current = getSpec(loadCarId()).id;
  const refresh = (): void => {
    for (const c of containers) {
      for (const b of c.querySelectorAll<HTMLElement>('.car-option')) {
        b.setAttribute('aria-checked', String(b.dataset.id === current));
      }
    }
  };
  const select = (spec: CarSpec): void => {
    if (spec.id === current) return;
    current = spec.id;
    try { localStorage.setItem(CAR_KEY, spec.id); } catch { /* 저장 불가 환경은 무시 */ }
    refresh();
    onChange(spec);
  };
  for (const container of containers) {
    for (const spec of CARS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'car-option';
      btn.dataset.id = spec.id;
      btn.setAttribute('role', 'radio');
      const { max, tops } = DRIVETRAINS[spec.id];
      btn.innerHTML = `${silhouette(spec)}<span class="name">${spec.name}</span><span class="spec">${Math.round(max * 3.6)} km/h · ${tops.length}단</span>`;
      btn.addEventListener('click', () => select(spec));
      container.appendChild(btn);
    }
  }
  refresh();
  return {
    current: () => getSpec(current),
    next: () => select(CARS[(CARS.findIndex((s) => s.id === current) + 1) % CARS.length]),
  };
}
