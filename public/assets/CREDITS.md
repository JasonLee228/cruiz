# 배경 재료 출처

모두 [Poly Haven](https://polyhaven.com) 의 CC0(퍼블릭 도메인) 자료를 내려받아 크기를 줄이고 형식을 바꾼 것입니다.
게임은 이 폴더의 파일만 읽고 Poly Haven 서버에는 요청하지 않습니다.
차, 건물, 다리, 등대, 터널, 산은 코드로 직접 만들었습니다.

| 파일 | 원본 | 가공 |
|---|---|---|
| sky_day | kloofendal_48d_partly_cloudy_puresky | HDR 파노라마를 감마 2.2, 최대 밝기 4배로 압축 |
| sky_sunset | kloppenheim_06_puresky | 위와 같고, 노을빛으로 색을 보정 |
| sky_night | qwantani_moonrise_puresky, 별과 은하수는 qwantani_night_puresky | 위와 같고, 두 하늘을 합성 |
| grass, grass_n | forrest_ground_01 | 색·법선 축소 |
| moss | rocky_terrain_02 | 색 축소 |
| gravel | grass_path_2 | 색 축소 |
| rock, rock_n | rock_face_03 | 색·법선 축소 |
| sand | coast_sand_01 | 색 축소 |
| asphalt, asphalt_n | asphalt_04 | 색·법선 축소 |
| plants, plants_n | island_tree_01, jacaranda_tree, tree_small_02, fir_tree_01, fir_sapling_medium, searsia_burchellii, searsia_lucida, wild_rooibos_bush, grass_medium_01 | 3D 모델을 여덟 방향에서 찍어 한 장으로 모음. 잎과 가지 사이 그늘은 Blender로 계산해 곱함(`scripts/scenery/plants.py`). 들꽃 여덟 칸은 직접 그림 |
| rocks.bin, rocks, rocks_n | namaqualand_cliff_01, namaqualand_cliff_02, mountainside, namaqualand_boulder_02, namaqualand_boulder_04 | 삼각형을 줄이고 사진을 한 장으로 모음. 틈의 그늘은 Blender로 계산해 꼭짓점마다 담음(`scripts/scenery/rocks.py`) |
| water_n | 직접 생성 | 물결 높이를 계산해 만든 법선 |
| cars/*.car | 직접 제작 | `scripts/cars/`의 코드로 만든 차 모델. 차에 새긴 글자는 [Inter](https://rsms.me/inter/) 글꼴(SIL OFL 1.1)의 윤곽 |

# 엔진 소리 출처

모두 [Freesound](https://freesound.org) 의 CC0(퍼블릭 도메인) 녹음입니다. 미리듣기용 음원을 받아
음량을 고르고, `scripts/engine-cycles.py` 로 엔진 사이클마다 시각을 표시했습니다. 게임은 `engine/` 폴더의 파일만 읽습니다.

| 파일 | 원본 (Freesound 번호) |
|---|---|
| engine/sports | [760645](https://freesound.org/s/760645/) Dodge Challenger SRT 배기음 (JorisDJN) |
| engine/hatch | [268622](https://freesound.org/s/268622/) Golf R 배기음, 낮은 회전은 [522221](https://freesound.org/s/522221/) Peugeot 308 |
| engine/classic | [808983](https://freesound.org/s/808983/) 복원한 Porsche 912 (vukongs) |
| engine/suv | 공회전과 낮은 회전은 [391671](https://freesound.org/s/391671/) Chevrolet Caprice (romanholtwick), 주행은 [652466](https://freesound.org/s/652466/) 1969년식 Dodge Charger (chandie) |
| engine/van | [331707](https://freesound.org/s/331707/) 1974년식 폭스바겐 비틀 (be_a_hero_not_a_patriot) |
