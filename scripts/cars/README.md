# 차 모델 만들기

스포츠와 해치백은 여기 있는 파이썬 코드로 만들어 `public/assets/cars/*.car`로 저장한다. 게임은 이 파일만 읽는다.

```
pip install numpy scipy scikit-image shapely trimesh pyfqmr embreex mapbox_earcut fonttools
cd scripts/cars
python3 rs.py .0105 ../../public/assets/cars/sports.car
python3 gti.py .0105 ../../public/assets/cars/hatch.car
```

첫 숫자는 격자 간격(m)이다. 작을수록 곱고 오래 걸린다. 한 대에 1분쯤 걸린다.

- `lib.py`: 곡선, 부드럽게 합치는 함수, 사진 카메라
- `build.py`: 차체 곡면을 메시로 바꾸고 틈, 등화류, 흡입구로 나누는 `Body`, 그늘 계산, 저장
- `kit.py`: 휠, 브레이크, 좌석, 번호판, 글자처럼 함께 쓰는 부품
- `rs.py`, `gti.py`: 차마다의 곡면과 부품

실차 사진은 비율을 재는 데만 썼고 저장소에 넣지 않았다. 글자는 Inter ExtraBold 글꼴의 윤곽에서 만든다. 글꼴 파일 위치는 `kit.py`의 `FONT`에 적는다.
