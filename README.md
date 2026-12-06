# football-predict

친구들끼리 쓰는 축구 승부예측 사이트. 사이버 캐시는 **현금으로 사고팔거나 환전하지 않는 포인트**다.

## 구조
- `scripts/fetch_matches.py`: football-data.org에서 경기 일정/결과를 받아 Firestore `matches`에 저장 (바뀐 경기만 씀)
- `.github/workflows/fetch-matches.yml`: 20분마다 자동 실행. 수동 실행 시 `dry_run`으로 결과만 확인 가능
- 정산 기준: **90분(정규시간) 결과**. 연장/승부차기는 제외 (`result90`)

## 대상 대회
PL, CL, EL, PD(라리가), BL1, SA(세리에A), FL1(리그1), WC

## 필요한 GitHub Secrets
| 이름 | 내용 |
|---|---|
| `FOOTBALL_DATA_TOKEN` | football-data.org API key |
| `FIREBASE_SERVICE_ACCOUNT` | Firebase service account JSON 전체 |

## 로컬 실행
```bash
pip install -r requirements.txt
python -m pytest -q
FOOTBALL_DATA_TOKEN=... python scripts/fetch_matches.py --dry-run
```
