# 효과음: earshot 연동

컷에 맞춰 효과음(우시·클릭·팝·히트 등)을 코드로 렌더하고, 내 효과음 폴더를 정리할 때 쓰는 보조 도구다.
이 서버의 일부가 아니라 별도 프로젝트 **[Leonxlnx/earshot](https://github.com/Leonxlnx/earshot)** 을 클로드 코드에 MCP로 붙여 쓴다.
earshot 코드는 이 저장소에 넣지 않는다. 명령과 옵션의 정확한 내용은 upstream 문서가 기준이다.

> 이 문서는 earshot **0.4.0** 기준으로 적었다 (2026-12). 버전이 바뀌면 `earshot doctor` 와 upstream 문서를 먼저 확인한다.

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

이미 설치한 위치 기준: `~/Documents/GitHub/earshot`.

```bash
cd ~/Documents/GitHub
git clone https://github.com/Leonxlnx/earshot.git
cd earshot
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[listen]" imageio-ffmpeg     # listen extra = 내 오디오 파일 분석용, ffmpeg는 imageio-ffmpeg로
earshot doctor                                 # 버전과 뱅크 개수 확인
```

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

## 한계

- 뱅크 소리는 코드로 만든 디자인 사운드다. 실제 현장음(문소리, 발소리, 사람 소리)이 필요하면 녹음 소스를 쓴다.
- 렌더는 몇 초지만 `earshot forge`(새 소리 탐색)와 `earshot fit`(녹음을 피팅)은 오래 걸리는 오프라인 작업이다. 편집 중에는 뱅크에서 렌더만 한다.
- 같은 id를 다른 맥에서 렌더해도 길이는 같고, 정점은 5ms, 엔벨로프는 0.5dB 안에서 맞는다.

## 참고

- upstream: https://github.com/Leonxlnx/earshot (README의 *Sound for films* 절에 bank, `earshot sfx`, `earshot kit`, presets, mix keys, Python/MCP 사용법이 있다)
