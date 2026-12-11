# 효과음: earshot 연동

컷에 맞춰 효과음(우시·클릭·팝·히트 등)을 코드로 렌더하고, 내 효과음 폴더를 정리할 때 쓰는 보조 도구다.
이 서버의 일부가 아니라 별도 프로젝트 **[Leonxlnx/earshot](https://github.com/Leonxlnx/earshot)** 을 클로드 코드에 MCP로 붙여 쓴다.
earshot은 이 저장소에 **git 서브모듈**(`external/earshot`, `v1.0.0` 고정)로 연결돼 있다. 코드를 복사해 넣지 않고 upstream 커밋을 가리키기만 한다. 명령과 옵션의 정확한 내용은 서브모듈 안의 upstream 문서가 기준이다: [`docs/SFX.md`](../external/earshot/docs/SFX.md)(효과음 뱅크·sfx·kit), [`docs/LIMITS.md`](../external/earshot/docs/LIMITS.md)(판정 한계).

> 이 문서의 설명은 earshot 0.4 문서를 바탕으로 적었고, 서브모듈은 그 뒤 버전인 1.0.0에 고정했다. 버전이 바뀌면 `earshot doctor` 와 위 문서를 먼저 확인한다.

## earshot이 하는 일

- **효과음 뱅크.** 252개 소리를 id(`<카테고리>/<멤버>`)로 바로 렌더한다. 모델·네트워크·녹음 샘플 없이 순수 DSP(numpy/scipy)로 만들어 몇 초면 끝난다.
- **컷에 겨누기.** `--dur`(길이)와 `--apex`(가장 센 지점이 오는 시각)로 소리의 정점을 화면 전환에 맞춘다.
- **모델 없는 검사.** `earshot sfx check` 가 아무 효과음 파일이나 검사한다.
- **킷(kit).** 영상 하나에 쓸 효과음 묶음을 JSON으로 정의하고 한 번에 렌더한다. 프리셋은 `calm`, `launch`.
- **내 폴더 분석.** 가지고 있는 효과음 폴더를 순위 매기거나 설명하게 할 수 있다 (MCP로 클로드에게 말로 시킨다).

| 뱅크 파일 | 개수 | 내용 |
|---|---|---|
| `forge_v2.json` | 183 | 34개 카테고리 (click, whoosh_fast, impact, riser, glitch, typing_key …) |
| `forge04.json` | 51 | 0.4 추가분: ui_pop, knock, cut_hit, mallet, drip, shutter, reverse_swell 등 |
| `fit.json` | 15 | 퍼블릭 도메인 녹음을 파라미터로 피팅한 소리 (`fit/<역할>/<이름>`) |
| `pluck.json` | 3 | 음정 있는 칼림바 (`pluck/kalimba` 등, 기본 C5) |

## 설치 (macOS)

### 방법 A: 이 저장소의 서브모듈로 (권장)

```bash
# 이 저장소를 새로 받을 때
git clone --recurse-submodules https://github.com/lyo2606/wmbb-premiere-mcp.git

# 이미 받아 둔 저장소라면
cd wmbb-premiere-mcp
git submodule update --init external/earshot

cd external/earshot
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[listen]" imageio-ffmpeg     # listen extra = 내 오디오 파일 분석용, ffmpeg는 imageio-ffmpeg로
earshot doctor                                 # 버전과 뱅크 개수 확인
```

서브모듈 버전 올리기 (upstream 새 릴리스가 나왔을 때):

```bash
cd external/earshot && git fetch --tags && git checkout v<새 버전> && cd ../..
git add external/earshot && git commit -m "chore: bump earshot to v<새 버전>"
```

`.venv`는 서브모듈 안에 생기지만 earshot 쪽 `.gitignore`가 무시하므로 이 저장소 커밋에 섞이지 않는다.

### 방법 B: 따로 클론 (지금 맥에 설치된 방식)

```bash
cd ~/Documents/GitHub
git clone https://github.com/Leonxlnx/earshot.git
cd earshot
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[listen]" imageio-ffmpeg
earshot doctor
```

이 문서의 나머지 경로는 방법 B(`~/Documents/GitHub/earshot`) 기준이다. 방법 A로 설치했다면 그 경로를 `<wmbb-premiere-mcp 경로>/external/earshot` 으로 바꿔 읽는다.

### 클로드 코드에 MCP로 등록

```bash
claude mcp add earshot --scope user -e EARSHOT_THREADS=3 -- \
  ~/Documents/GitHub/earshot/.venv/bin/python -m earshot mcp
```

- `--scope user` 라 어느 폴더에서 클로드 코드를 열어도 쓸 수 있다.
- `EARSHOT_THREADS=3` 은 렌더·분석 스레드 수. 프리미어와 같이 돌릴 때 맥이 버벅이지 않게 낮춰 둔 값이다.
- 등록 확인: `claude mcp list` 에 `earshot` 이 보이면 된다.

### 주의: 터미널에서 CLI를 쓸 때

`earshot` 명령을 터미널에서 직접 쓸 때는 **먼저 가상환경을 켠다.** 켜지 않으면 ffmpeg를 못 찾아 mp3/m4a 같은 파일을 읽지 못한다.

```bash
source ~/Documents/GitHub/earshot/.venv/bin/activate
```

MCP로 쓸 때는 등록할 때 venv의 python을 지정했으므로 따로 켤 필요 없다.

## 프리미어 편집에서 쓰는 법

### 1. 뱅크에서 고르기

```bash
earshot sfx list --kind whoosh        # 우시 계열
earshot sfx list --kind click         # 클릭
earshot sfx list --kind hit           # 히트·임팩트
```

편집에서 자주 쓰는 조합:

| 상황 | 추천 id / kind |
|---|---|
| 장면 전환, 텍스트 슬라이드 | `whoosh_fast/*`, `swish/*`, `swipe/*` |
| 자막·강조 자막 팝업 | `ui_pop/*`, `pop/*`, `pro_pop_in/*` |
| 컷에 무게 싣기 | `cut_hit/*`, `pro_impact/*`, `sub_drop/*` |
| 화면 클릭·UI 시연 | `click/*`, `pro_click/*`, `typing_key/*` |
| 스냅 줌, 휘핑 컷 | `shutter/*` |
| 다음 장면으로 끌어올리기 | `riser/*`, `reverse_swell/*` (영상당 한 번) |
| 정답·포인트 강조 | `notify/*`, `mallet/*`, `pluck/kalimba` |

### 2. 컷에 맞춰 한 테이크 렌더

```bash
earshot sfx render whoosh_fast/crisp -o w.wav --dur 0.8 --apex 0.32
earshot sfx render pluck/kalimba -o e5.wav --pitch E5
earshot sfx check w.wav
```

`--apex 0.32` 는 "파일 시작에서 0.32초 지점이 가장 세다"는 뜻이다. 프리미어에 놓을 때는 이렇게 계산한다.

```
클립 시작 위치 = 컷 시각 − apex
예) 컷이 00:01:12.500 이면 → 00:01:12.180 에 w.wav 를 놓는다
```

이 MCP 서버의 `insert_clip`(overwrite 모드)으로 오디오 트랙에 놓을 수 있다. 놓은 뒤에는 `list_sequence_tracks` 로 실제 위치를 재조회해 확인한다 (이 저장소의 검증 원칙과 같다).

### 3. 영상 하나 분량은 킷으로

효과음을 여러 개 쓰는 영상은 하나씩 렌더하지 말고 킷을 만든다.

```bash
earshot kit init --preset calm -o audio/kit.json        # 차분한 브이로그·설명 영상
earshot kit init --preset launch -o audio/kit.json      # 음악 위주의 짧은 런칭·홍보 영상
earshot kit render audio/kit.json --out audio/kit       # 테이크 + audio/kit/kit.lock.json (캐시됨)
earshot kit check audio/kit.json --out audio/kit        # id·옵션·모든 테이크 검사
earshot kit audition audio/kit.json -o audition.wav     # 역할별로 이어 붙여 한 번에 들어 보기
```

- `kit.lock.json` 에 각 테이크의 실측 싱크 지점이 들어 있다. 프리미어에 배치할 때 이 값을 기준으로 놓는다.
- `launch` 프리셋은 배경음악과 컷에 맞춰 위치를 잡는다. 배경음 대비 레벨 같은 믹스 값은 킷 JSON의 mix key로 조정한다 (키 이름과 기본값은 upstream 문서의 *mix keys* 절).
- `riser`·`reverse_swell` 은 정점 뒤에 꺼지는 소리라 킷에서 `peak` 기준으로 정렬된다. 컷 직후 정점이 오게 놓는 소리다.

### 4. 내 효과음 폴더 정리

가지고 있는 효과음 폴더(예: `~/Documents/GitHub/배경음/효과음.1`, `효과음.2`)는 클로드 코드에서 말로 시킨다.

- 「효과음.1 폴더에서 우시 소리 순위 매겨줘」
- 「효과음.2 폴더 파일들 각각 어떤 소리인지 설명해줘」
- 「이 폴더에서 자막 팝업에 쓸 만한 짧은 팝 5개 골라줘」

earshot MCP가 파일을 분석해 순위와 설명을 돌려준다 (listen extra 필요).

## earshot 판단을 어디까지 믿을까

earshot이 주는 건 **측정값**이지 취향이 아니다. 판정을 그대로 편집에 반영하기 전에 아래 구분을 본다. (upstream *What earshot can and cannot judge* 문서 요약, 0.4.0 기준)

### 믿어도 되는 것

- **측정값**: 라우드니스(LUFS, true peak, LRA), 타이밍(온셋, 컷·큐 프레임과의 오프셋을 ms 단위로), 레벨, 스펙트럼, 엔벨로프, 클리핑, 무음, 일정한 음악의 템포. 계측기 값이다.
- **"내가 찾던 종류의 소리인가"**: 키 입력, 우시, 빗소리, 유리 '팅'처럼 단독으로 들리는 소리에서 `strong` 판정은 매우 믿을 만하다. `plausible`·`weak`는 한 번 더 들어 본다.
- **후보 고르기(`rank`)와 깨끗한 구간 찾기(`find`)**: 실제 녹음 폴더에서 쓸 만하다. 효과음 폴더 정리는 여기에 기댄다.
- **소리가 화면에 맞았는지**: 강한 히트와 컷 사이 오프셋 (참고 영상 기준 중앙값 0ms, 96%가 1프레임 안).
- **노골적인 합성음 판별**(노이즈 라이저, 단순 FM 벨, 테스트 톤): 판정이 확실할 때 약 92% 정확. 단 단순 삐 소리는 덜 정확하다.

### 참고만 할 것

- **음악이 깔린 믹스 속 이벤트 이름**: 노출된 소리는 절반, 음악 밑 소리는 4분의 1 정도만 맞다. 시각·레벨은 맞고 이름은 추측이다.
- **음악 장르·분위기**: 자주 틀린다. 악기, 비, 새, 목소리 감지는 대체로 맞다.
- **디자인된 라이브러리 효과음의 "uncertain"**: 가짜라는 뜻이 아니라 "디자인된 소리"라는 뜻으로 읽는다.
- **launch 스코어카드 기준값**: 저자가 고른 런칭 영상 7편(SaaS/AI 런칭, 키네틱 타이포, UI 데모) 스타일이다. 우리 브이로그·설명 영상에 그대로 맞출 필요 없다. 원하면 좋아하는 영상으로 `earshot profile`을 만든다.
- **"히트 없는 컷" 목록**: 우시·라이저 같은 부드러운 소리를 놓치기도 한다. 소리를 더 넣기 전에 시트를 직접 본다.
- **진짜/합성 판정은 길이에 따라 기준이 다르다**: 6초 이하와 그보다 긴 파일의 임계값이 다르므로, 여러 테이크가 든 파일 말고 **실제로 쓸 구간**(`--start/--end`)으로 판정한다.
- **0.5초 미만 원샷의 AudioSet 라벨**: 근처 클래스(스위시→Zipper, 클릭→Finger snapping)로 나와도 무시. Speech·Music·Engine처럼 아예 다른 클래스만 경고로 본다.

### 판단 못 하는 것

- **취향과 감정**: 예쁜지, 브랜드에 맞는지, 만족스러운지. "컷 4ms 뒤에 떨어지는 3ms 어택의 묵직한 키 소리"까지는 말해도 "고급스럽다"는 말 못 한다. 최종 판단은 귀로 한다.
- **큰 실제 믹스 밑에 깔린 코드 생성 레이어**: 대개 놓친다. 최종 믹스 말고 소스 파일·스템을 검사한다.
- **출처·라이선스**: 합성 여부만 듣지 라이선스는 모른다. 사용 가능 여부는 각 소스 페이지에서 직접 확인한다.
- **14kHz 이상**(모델 한계): 고역·히스·코덱 컷오프는 `measure`(bandwidth, bands)로 본다.
- **말의 내용**: 목소리는 감지하지만 받아쓰기는 안 한다. 자막·전사는 이 저장소의 Whisper 파이프라인이 맡는다.

### 실무 주의

- **콜드 스타트**: CLI는 호출마다 모델을 새로 올려 20~40초 걸린다. 여러 파일을 볼 때는 MCP로 쓰는 게 빠르다 (서버가 모델을 한 번만 올린다). `doctor`는 `--load` 없이 가볍다.
- **캐시**: 경로·크기·수정 시각·샘플 블록으로 키를 잡는다. 같은 이름으로 다시 렌더했는데 결과가 이상하면 `timeline --fresh` 를 쓰거나 파일을 touch 한다.
- **컷 감지**: 큰 화면 변화만 잡는다 (깜빡이는 커서도 컷으로 친다). 느린 디졸브는 놓친다.

### 소리 만들기(`make` / `build`)의 한계

- **카탈로그에 없는 소리를 설명만으로 못 만든다.** 가장 가까운 디자인을 주고 "earshot makes no X; Y is only the nearest" 라고 알려 준다. 그때는 다른 계열 후보 3개와 `earshot build` 명령을 같이 준다.
- **아무도 녹음하지 않은 실제 소리는 사실적이지 않다.** 학습된 실제 소리는 퍼블릭 도메인 녹음이 있는 309가지뿐이고, 나머지는 물리 기반 디자인이라 덜 사실적이다.
- **카탈로그 소리의 패닝은 `make`가 하지 않는다.** 좌우 배치는 프리미어에서 한다.
- **귀로 검증된 범위가 좁다.** 측정·오디트는 코드로 했지만, 귀 검증은 관리자 한 명이 비맹검으로 일부만 했다. 최근 추가분(ui 세트, 필름·모션 히트 등)은 아직 아무도 귀로 판정하지 않았다. `heard as` 줄은 모델이 그렇게 들었다는 뜻일 뿐 품질 점수가 아니다.

**편집에 쓰는 원칙:** 타이밍·레벨·클리핑은 earshot 수치를 믿고, 어떤 소리를 쓸지와 어울리는지는 직접 듣고 정한다. 이 저장소의 "성공 보고 대신 실측" 원칙과 같다.

## 그 밖의 한계

- 뱅크 소리는 코드로 만든 디자인 사운드다. 실제 현장음(문소리, 발소리, 사람 소리)이 필요하면 녹음 소스를 쓴다.
- 렌더는 몇 초지만 `earshot forge`(새 소리 탐색)와 `earshot fit`(녹음을 피팅)은 오래 걸리는 오프라인 작업이다. 편집 중에는 뱅크에서 렌더만 한다.
- 같은 id를 다른 맥에서 렌더해도 길이는 같고, 정점은 5ms, 엔벨로프는 0.5dB 안에서 맞는다.

## 참고

- upstream: https://github.com/Leonxlnx/earshot (서브모듈 `external/earshot`, README의 *Sound for films* 절과 *What earshot can and cannot judge* 문서에 bank, `earshot sfx`, `earshot kit`, presets, mix keys, Python/MCP 사용법과 판정 한계가 있다)
