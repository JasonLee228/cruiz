import * as THREE from 'three';
import './world/fog'; // 재질을 만들기 전에 안개 셰이더를 바꿔 둔다
import { Car } from './car/car';
import { trafficSize, TrafficView } from './car/trafficModels';
import { CARS, getSpec, modelReady } from './car/models';
import { CameraRig } from './car/camera';
import { Input } from './input';
import { ChunkManager, roadsideSamples, setNightLights } from './world/chunks';
import { loadRocks } from './world/rocks';
import { sharpen, texturesReady } from './world/textures';
import { Sky } from './world/sky';
import { disposeGroup, Landmarks } from './world/landmarks';
import { loadCarId, mountCarPicker } from './ui/carPicker';
import { watchForUpdate } from './ui/updateToast';
import { createPost } from './post';
import { Quality } from './quality';
import { mapAt, mapStart, type MapId } from './world/path';
import { Sound } from './audio';
import { Traffic } from './world/traffic';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false }); // 장면은 post.ts의 MSAA 버퍼에 그린다
renderer.debug.checkShaderErrors = import.meta.env.DEV; // 배포판에서는 셰이더마다 결과를 기다리지 않는다
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const sky = new Sky(scene);
const world = new ChunkManager(scene);
const landmarks = new Landmarks(scene);
const rocksReady = loadRocks(); // 차와 함께 받는다
await modelReady(getSpec(loadCarId()));
const car = new Car(loadCarId() ?? undefined);
scene.add(car.object);
const traffic = new Traffic(trafficSize);
const trafficView = new TrafficView(traffic);
car.traffic = traffic.same;
/** 다른 차 모델이 다 준비됐는지. 그 전에는 빈 도로를 달린다. */
let trafficReady = false;
const rig = new CameraRig();
const input = new Input(canvas);
const post = createPost(renderer, scene, rig.camera);
const quality = new Quality(renderer, post, sky.sun);
const sound = new Sound();

// FPS 표시 (설정에서 켜고 끈다, 켠 상태는 저장)
const fpsBox = document.getElementById('fps')!;
const fpsToggle = document.getElementById('opt-fps') as HTMLInputElement;
const FPS_KEY = 'cruiz.showFps';
try { fpsToggle.checked = localStorage.getItem(FPS_KEY) === '1'; } catch { /* 무시 */ }
fpsBox.hidden = !fpsToggle.checked;
fpsToggle.addEventListener('change', () => {
  fpsBox.hidden = !fpsToggle.checked;
  try { localStorage.setItem(FPS_KEY, fpsToggle.checked ? '1' : '0'); } catch { /* 무시 */ }
});
const QUALITY_LABEL = { high: '높음', medium: '중간', low: '낮음' } as const;
let fpsFrames = 0;
let fpsTime = 0;
let fpsWorst = 0;
function updateFps(raw: number): void {
  fpsFrames++;
  fpsTime += raw;
  fpsWorst = Math.max(fpsWorst, raw);
  if (fpsTime < 0.5) return;
  if (!fpsBox.hidden) fpsBox.textContent = `${Math.round(fpsFrames / fpsTime)} fps · 최대 ${Math.round(fpsWorst * 1000)}ms · 화질 ${QUALITY_LABEL[quality.level]} ${canvas.width}×${canvas.height}`;
  fpsFrames = 0;
  fpsTime = 0;
  fpsWorst = 0;
}

const hud = document.getElementById('hud')!;
const hudSpeed = document.getElementById('hud-speed')!;
const hudGear = document.getElementById('hud-gear')!;
const hudGearUnit = hudGear.nextElementSibling as HTMLElement;
const hudRev = document.getElementById('hud-rev') as unknown as SVGPathElement;
let shownRev = '';
const hudDistance = document.getElementById('hud-distance')!;
const hudMode = document.getElementById('hud-mode')!;
const startScreen = document.getElementById('start')!;
const startButton = document.getElementById('start-button')!;
const heroTitle = document.getElementById('hero-title')!;
const heroSub = document.getElementById('hero-sub')!;
const settingsBtn = document.getElementById('btn-settings')!;
const settingsPanel = document.getElementById('settings-panel')!;
const soundBtn = document.getElementById('btn-sound')!;
const phaseIcon = document.querySelector('#btn-phase use')!;
const autoBtn = document.getElementById('btn-auto')!;
const pedals = document.getElementById('pedals')!;

const COPY = {
  day: ['Just Drive', 'Beautiful roads, brighter days.'],
  sunset: ['A Softer Way to Anywhere', 'No destinations. Just good roads.'],
  night: ['Same Roads, New Feelings.', 'Day, sunset, or night — the road is always yours.'],
} as const;
/** 시작 화면 구도: 낮에는 차 앞모습, 노을과 밤에는 해와 불빛을 마주 보는 뒷모습 */
const SHOW_ANGLE = { day: -0.75, sunset: -2.35, night: -2.5 } as const;
let shownPhase = '';
function syncTheme(): void {
  const phase = sky.phase;
  if (phase === shownPhase) return;
  shownPhase = phase;
  document.body.dataset.phase = phase;
  [heroTitle.textContent, heroSub.textContent] = COPY[phase];
  document.querySelectorAll<HTMLElement>('[data-theme-set]').forEach((b) => b.classList.toggle('active', b.dataset.themeSet === phase));
  rig.showTarget = SHOW_ANGLE[phase];
  phaseIcon.setAttribute('href', `#icon-${phase}`);
}
document.querySelectorAll<HTMLElement>('[data-theme-set]').forEach((b) =>
  b.addEventListener('click', () => sky.setPhase(b.dataset.themeSet as 'day' | 'sunset' | 'night')),
);
// 좁은 화면에서는 시간대 글자 버튼 대신 아이콘 하나로 낮 → 노을 → 밤을 돌린다.
const NEXT_PHASE = { day: 'sunset', sunset: 'night', night: 'day' } as const;
document.getElementById('btn-phase')!.addEventListener('click', () => sky.setPhase(NEXT_PHASE[sky.phase]));
settingsBtn.addEventListener('click', () => {
  settingsPanel.hidden = !settingsPanel.hidden;
  settingsBtn.setAttribute('aria-expanded', String(!settingsPanel.hidden));
});
// 소리 켜기/끄기 (켠 상태는 저장). 실제 재생은 첫 클릭·터치에서 시작된다.
soundBtn.setAttribute('aria-pressed', String(sound.enabled));
soundBtn.addEventListener('click', () => {
  sound.setEnabled(!sound.enabled);
  soundBtn.setAttribute('aria-pressed', String(sound.enabled));
});

// 차종 선택: 시작 화면과 주행 중 왼쪽 아래 패널이 같은 선택을 공유한다.
const garage = document.getElementById('garage')!;
const garageButton = document.getElementById('garage-button')!;
const garagePanel = document.getElementById('garage-panel')!;
const garageName = document.getElementById('garage-name')!;
const picker = mountCarPicker([document.getElementById('car-picker')!, garagePanel], (spec) => {
  garageName.textContent = spec.name;
  // 모델 파일을 받는 동안에는 타던 차로 계속 달린다
  void modelReady(spec).then(async () => {
    if (picker.current() !== spec) return;
    const fresh = car.prepare(spec);
    if (fresh) await post.compile(fresh); // 셰이더가 다 될 때까지도 타던 차로 달려 멈칫하지 않는다
    if (picker.current() !== spec) return;
    car.setType(spec);
    sound.setCar(spec);
  });
});
garageName.textContent = picker.current().name;
function setGarageOpen(open: boolean): void {
  garagePanel.hidden = !open;
  garageButton.setAttribute('aria-expanded', String(open));
}
garageButton.addEventListener('click', () => setGarageOpen(garagePanel.hidden));
window.addEventListener('pointerdown', (e) => {
  if (!garagePanel.hidden && !(e.target as HTMLElement).closest('#garage')) setGarageOpen(false);
});
window.addEventListener('keydown', (e) => {
  if (e.repeat || !started) return;
  if (e.key.toLowerCase() === 'v') picker.next();
  if (e.key === 'Escape') setGarageOpen(false);
});

// 맵 바꾸기: 화면을 잠깐 가리고 그 맵이 시작하는 곳으로 옮긴다. 그대로 달리면 두 맵이 번갈아 이어진다.
const MAP_NAME = { coast: '해안도로', city: '도시고속도로' } as const;
const mapCover = document.getElementById('map-cover')!;
const mapIcon = document.querySelector('#btn-map use')!;
let shownMap: MapId | '' = '';
/** 맵을 바꾸며 건너뛴 거리. 계기판 주행 거리에서 뺀다. */
let skipped = 0;
/** 옮겨 가는 중: 가리는 중(covering) → 새 자리를 만드는 중(building) */
let moving: 'covering' | 'building' | null = null;
function syncMap(map = mapAt(car.z)): void {
  if (map === shownMap) return;
  shownMap = map;
  document.querySelectorAll<HTMLElement>('[data-map-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mapSet === map)));
  mapIcon.setAttribute('href', `#icon-${map}`);
}
function changeMap(map: MapId): void {
  if (moving || map === mapAt(car.z)) return;
  moving = 'covering';
  syncMap(map);
  mapCover.textContent = MAP_NAME[map];
  mapCover.classList.add('on');
  setTimeout(() => {
    const to = mapStart(map, car.z);
    skipped += to - car.distance;
    car.distance = to;
    world.clear();
    traffic.clear();
    moving = 'building';
  }, 300); // style.css의 #map-cover 전환 시간
}
const otherMap = (): MapId => (mapAt(car.z) === 'city' ? 'coast' : 'city');
document.querySelectorAll<HTMLElement>('[data-map-set]').forEach((b) => b.addEventListener('click', () => changeMap(b.dataset.mapSet as MapId)));
document.getElementById('btn-map')!.addEventListener('click', () => changeMap(otherMap()));
window.addEventListener('keydown', (e) => {
  if (!e.repeat && e.key.toLowerCase() === 'n') changeMap(otherMap());
});

input.onToggleCamera = () => rig.next();
const manualBtn = document.getElementById('btn-manual')!;
const autoKey = document.getElementById('key-auto')!;
const manualKey = document.getElementById('key-manual')!;
function syncMode(): void {
  const mode = input.state.mode;
  hudMode.hidden = mode === 'assist';
  hudMode.textContent = mode === 'auto' ? 'AUTO' : 'MANUAL';
  hudMode.classList.toggle('manual', mode === 'manual');
  autoBtn.setAttribute('aria-pressed', String(mode === 'auto'));
  manualBtn.setAttribute('aria-pressed', String(input.manual));
  autoKey.setAttribute('aria-pressed', String(mode === 'auto'));
  manualKey.setAttribute('aria-pressed', String(mode === 'manual'));
}
input.onModeChange = syncMode;

// 터치 기기용 버튼 (페달, 자동 주행, 카메라). CSS가 터치 기기에서만 보여준다.
input.bindPedal(document.getElementById('pedal-up')!, 1);
input.bindPedal(document.getElementById('pedal-down')!, -1);
autoBtn.addEventListener('click', () => input.toggleAutopilot());
manualBtn.addEventListener('click', () => input.toggleManual());
document.getElementById('btn-camera')!.addEventListener('click', () => rig.next());

// 설정 패널의 단축키 목록은 눌러서도 쓴다. 핸들과 속도는 누르고 있는 동안만 듣는다.
input.bindSteer(document.getElementById('key-left')!, -1);
input.bindSteer(document.getElementById('key-right')!, 1);
input.bindPedal(document.getElementById('key-up')!, 1);
input.bindPedal(document.getElementById('key-down')!, -1);
autoKey.addEventListener('click', () => input.toggleAutopilot());
manualKey.addEventListener('click', () => input.toggleManual());
document.getElementById('key-camera')!.addEventListener('click', () => rig.next());
document.getElementById('key-car')!.addEventListener('click', () => picker.next());
document.getElementById('key-map')!.addEventListener('click', () => changeMap(otherMap()));

// 출발 전에는 자동 주행으로 천천히 달리며 배경처럼 보여준다.
let started = false;
input.state.mode = 'auto';
car.targetSpeed = 12;

function start(): void {
  if (started) return;
  started = true;
  rig.begin();
  document.body.classList.add('driving');
  startScreen.classList.add('hidden');
  hud.hidden = false;
  garage.hidden = false;
  pedals.hidden = false;
  input.active = true;
  settingsPanel.querySelectorAll('button').forEach((b) => { b.disabled = false; }); // 운전 조작은 출발한 뒤에만
  input.setMode(input.freeMode);
  car.autoPace = true;
  syncMode();
  car.targetSpeed = 22;
}
startButton.addEventListener('click', start);
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest?.('.car-picker')) return;
  if (!started && (e.key.startsWith('Arrow') || (!(e.target instanceof HTMLButtonElement) && (e.key === 'Enter' || e.key === ' ')))) start();
});

window.addEventListener('resize', () => {
  quality.resize();
  rig.resize();
});

/** 값이 바뀔 때만 쓴다. 같은 글자라도 다시 쓰면 브라우저가 화면을 새로 배치한다. */
function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** 셰이더는 전조등이 켜졌을 때와 꺼졌을 때가 다르다. 둘 중 하나를 만들기 시작한다. */
function compileFor(night: number): Promise<unknown> {
  car.setNight(night);
  const done = post.compile(scene);
  car.setNight(sky.night);
  return done;
}

/**
 * 첫 화면에 보이는 것만 준비한다. 셰이더는 작은 배경 사진을 받는 동안 한꺼번에 만들기 시작한다.
 * 그리면서 만들면 하나씩 기다리느라 몇 배 오래 걸린다.
 */
async function warmUp(): Promise<void> {
  await rocksReady;
  car.update(0, input.state);
  sky.update(0, car.object.position);
  world.update(car.z);
  landmarks.update(car.z, sky.night);
  await Promise.all([texturesReady, compileFor(sky.night)]);
  sky.updateEnvironment(renderer);
}

/**
 * group의 셰이더를 다 만든 다음 화면 밖에서 낮과 밤, 밖과 운전석을 한 번씩 그려 둔다. 처음 만날 때 멈칫하지 않는다.
 * setup은 그리기 직전마다 부른다.
 */
async function rehearse(group: THREE.Group, setup = (): void => {}): Promise<void> {
  group.visible = false;
  scene.add(group);
  await Promise.all([compileFor(1), compileFor(0)]);
  for (const night of [0, 1]) for (const cockpit of [false, true]) {
    await new Promise(requestAnimationFrame);
    const inside = car.setCockpit(cockpit);
    car.setNight(night);
    setup();
    group.visible = true;
    post.rehearse();
    group.visible = false;
    car.setCockpit(inside);
    car.setNight(sky.night);
  }
}

/** 첫 화면이 뜬 뒤, 아직 안 나온 것(밤, 운전석, 터널, 도시, 다른 차)을 뒤에서 준비한다. */
async function prepareRest(): Promise<void> {
  const samples = Landmarks.samples().add(roadsideSamples());
  samples.traverse((o) => { o.frustumCulled = false; });
  await Promise.all([rehearse(samples), post.compileEffects()]);
  scene.remove(samples);
  disposeGroup(samples);
  await trafficView.build();
  await rehearse(trafficView.group, () => trafficView.rehearse());
  trafficView.group.visible = trafficReady = true;
}

const clock = new THREE.Clock();
let elapsed = 0;

function frame(): void {
  const raw = clock.getDelta();
  const dt = Math.min(raw, 1 / 20);
  quality.update(raw);
  updateFps(raw);
  elapsed += dt;

  if (started) input.update();
  if (moving === 'building') {
    car.update(0, input.state); // 새 자리가 다 만들어질 때까지 속도를 지킨 채 기다린다
    if (world.fill(car.z)) {
      moving = null;
      mapCover.classList.remove('on');
    }
  } else {
    car.update(dt, input.state);
    world.update(car.z);
    if (started && trafficReady) traffic.update(dt, car.vehicle);
  }
  if (!moving) syncMap();
  sky.update(dt, car.object.position);
  landmarks.update(car.z, sky.night);
  syncTheme();
  car.setNight(sky.night);
  rig.update(dt, car, elapsed);
  if (trafficReady) trafficView.update(rig.camera);
  if (rig.settled) world.behind = 1;
  sky.aim(rig.camera);
  sound.update(car.speed, car.gearbox, sky.night);

  setText(hudSpeed, Math.round(car.speed * 3.6).toString());
  setText(hudGear, String(car.gearbox.gear));
  const rev = (100 - Math.min(car.gearbox.rev, 1) * 100).toFixed(0);
  if (rev !== shownRev) hudRev.style.strokeDashoffset = shownRev = rev;
  setText(hudGearUnit, ['▼', '단', '▲'][car.gearbox.recent + 1]);
  setText(hudDistance, ((car.distance - skipped) / 1000).toFixed(1));

  post.setNight(sky.night);
  setNightLights(sky.night);
  sky.updateEnvironment(renderer);
  post.render();
  requestAnimationFrame(frame);
}

if (import.meta.env.PROD) watchForUpdate();

// 테스트·스크린샷용 훅
(window as unknown as { cruiz: unknown }).cruiz = { car, sky, rig, start, quality, renderer, input, world, sound, traffic };

// 첫 화면에 필요한 것(약 1.5MB)만 받고 시작한다. 나머지는 달리는 동안 이어서 받는다.
void warmUp().then(async () => {
  clock.getDelta();
  document.body.classList.add('ready');
  requestAnimationFrame(frame);
  sound.setCar(picker.current()); // 엔진 소리(약 1MB)가 첫 화면에 쓸 사진과 회선을 나눠 쓰지 않게 뒤로 미룬다
  await new Promise((r) => setTimeout(r, 1000)); // 풍경이 다 나타날 때까지는 그래픽 칩에 다른 일을 시키지 않는다
  await Promise.all([sharpen(), prepareRest()]);
  for (const spec of CARS) void modelReady(spec); // 나머지 차도 미리 받아 둔다
});
