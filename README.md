# Cruiz

웹브라우저에서 바로 시작하는, 끝없이 달리는 드라이빙. 회원가입도, 목적지도 없어요.

## 실행

```bash
npm install
npm run dev      # 개발 서버
npm run build    # dist/ 에 정적 빌드
```

## 조작

| 키 | 동작 |
|---|---|
| ← → | 핸들 |
| ↑ ↓ | 가속 페달, 브레이크 (떼면 그 속도를 유지) |
| A | 자동 주행 (앞차는 알아서 추월) |
| C | 카메라 (추적 / 운전석 / 시네마틱) |
| N | 맵 바꾸기 (해안도로 / 도시고속도로) |

모바일에서는 화면 왼쪽/오른쪽을 눌러 핸들을 돌려요.

## 구조

```
src/
  main.ts           진입점, 게임 루프
  input.ts          키보드/터치 입력
  car/car.ts        주행 (속도, 핸들, 차선)
  car/models.ts     차 5종의 치수와 색
  car/shell.ts      차체 곡면을 만드는 함수와 부품 조립
  car/paint.ts      도장 그림: 창문, 문틈, 등화류를 미터 좌표로 그려 차체에 투영
  car/model.ts      스포츠, 해치백 모델 파일(public/assets/cars/*.car)을 읽고 재질을 입힘
  car/shade.ts      나머지 차의 구석 그늘
  car/exterior.ts   차종별 겉모습 / wheel.ts 바퀴 / cockpit.ts 운전석
  car/camera.ts     카메라 모드
  car/trafficModels.ts 다른 차 그리기 (모양은 trafficShapes.worker.ts가 뒤에서 만듦)
  car/gearbox.ts    차종별 구동계 (엔진 힘, 변속, 공기저항, 엔진브레이크)
  audio.ts          주행 소리. 엔진 녹음을 길게 재생하는 일은 engineTape.js
  ui/updateToast.ts 새 버전이 배포되면 새로고침 안내 (빌드마다 생기는 version.json과 비교)
  world/path.ts     도로 중심선과 지형 높이 (z의 함수라 이음매 없이 무한)
  world/traffic.ts  다른 차의 움직임과 차선 판단 (오토의 추월도 여기 함수를 씀)
  world/chunks.ts   80m 청크 단위로 지형·도로·나무 생성/제거
  world/sky.ts      하루 순환(아침→한낮→노을→밤→새벽), 하늘 사진, 해와 달, 반사
  world/ground.ts   땅 재질 / road.ts 도로 / water.ts 바다 / plants.ts 식물 / rocks.ts 바위
  world/landmarks.ts 섬 마을, 대교와 도시, 터널
  world/city.ts     도시고속도로 청크 / facade.ts 고층 건물 / along.ts 두 맵이 함께 쓰는 길가 도형
scripts/check-gearbox.ts 구동계 점검 (최고 속도, 변속, 회전수)
scripts/check-traffic.ts 다른 차 점검 (겹침, 길 이탈, 밀도)
scripts/engine-cycles.py 엔진 녹음을 사이클 단위로 표시 (결과: public/assets/engine, src/engineCycles.json)
public/assets/      배경 사진과 바위 모델, 엔진 녹음 (CC0, 출처는 CREDITS.md)
```

백엔드 없음. `npm run build` 결과물을 GitHub Pages 등 정적 호스팅에 올리면 돼요.
