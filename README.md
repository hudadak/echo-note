# Echo Note | 음성 회의 도우미

**[Vercel 시연 열기](https://echo-note-seong121.vercel.app/) · [브라우저 버전 설치 및 배포](vercel-app/README.md) · [Windows 음성 설정](docs/audio.md)**

회의 중 발언을 한국어로 기록하고, 업무·기한·결정 사항을 근거 발언과 연결합니다. 브라우저 버전의 진행자 모드는 대화가 잠시 멈췄을 때 빠진 정보를 질문합니다.

## 자동 음성 개입 시연

1. [시연 페이지](https://echo-note-seong121.vercel.app/)에서 새 회의를 만들고 **진행자**를 선택합니다.
2. **자동 개입**이 켜진 상태에서 녹음을 시작하거나 발언을 직접 입력합니다.
3. “발표 자료는 오후 5시까지 준비하자”라고 말한 뒤 잠시 기다립니다.
4. 담당자가 없으면 “발표 자료 관련해서, 누가 맡을까요?”라고 묻습니다. 안내 중에는 마이크 입력을 멈추고 안내가 끝나면 다시 듣습니다.

기기에 한국어 음성이 없으면 안내문이 화면에 표시됩니다. **음성 중지**는 현재 재생을 끄고, **자동 개입**을 해제하면 이후 질문도 멈춥니다.

## 실행 버전 선택

| 구분 | [Vercel 브라우저 버전](vercel-app/) | Windows 워크스테이션 버전 |
| --- | --- | --- |
| 실행 | 링크 접속 또는 Vite | FastAPI와 React |
| 발언 감지 및 전사 | 음량 기준, Whisper Tiny | Silero VAD, Whisper Large V3 Turbo |
| 회의 분석 | 한국어 키워드와 시간 표현 규칙 | Ollama와 Qwen |
| 진행자 | 자동 질문, 수동 안내 | 사용자 승인 후 안내 |
| 데이터 저장 | 접속한 브라우저의 localStorage | 서버의 SQLite |
| 코드 | [개입 판단](vercel-app/src/facilitator.ts) · [발언 처리](vercel-app/src/browser.ts) | [음성 처리](backend/audio.py) · [분석](backend/analysis.py) |

웹 시연은 Windows 서버에 연결하지 않습니다. 다른 기기에서 같은 링크를 열어도 회의 기록은 공유되지 않습니다.

## 개발 영역

| 브랜치 | 역할 | 주요 코드 |
| --- | --- | --- |
| **feature/audio** · seong121 | 마이크 입력, 발언 감지, 전사, 화자 표시, 음성 안내 | [음성 처리](backend/audio.py) · [마이크](frontend/src/audio.ts) · [재생 UI](frontend/src/Voice.tsx) |
| feature/llm-agent | 회의 분석, 안건과 결정 추적, 출력 규격 | [분석](backend/analysis.py) · [데이터 모델](backend/schema.py) |
| 공통 | 회의 API, 화면, 기록 저장 | [FastAPI](backend/main.py) · [React](frontend/src/main.tsx) · [저장소](backend/store.py) |

## Windows 버전 음성 기능

브라우저가 마이크 입력을 16 kHz 모노 PCM으로 변환합니다. 서버는 WebSocket으로 32ms씩 받아 Silero VAD로 발언을 구분하고, Whisper Large V3 Turbo로 전사합니다. 발언마다 ID와 시간 범위를 저장해 분석 결과에서 원문을 확인할 수 있습니다.

| 기능 | 사용 방법 | 필요한 설정 |
| --- | --- | --- |
| 실시간 자막 | 마이크 선택 → 녹음 시작 → 잠시 쉬어 발언 확정 | 마이크 권한과 Whisper 모델 |
| 화자 이름 수정 | 발언 위의 화자 버튼 클릭 → 이름 입력 | 기본 제공 |
| 음성 안내 | 진행자 모드 → 진행 상황 안내 → 일시정지 → 승인하고 읽기 → 녹음 재개 | 기기 내 한국어 음성 또는 [MeloTTS](backend/tts.py) |
| 자동 화자 분리 | 회의 시작 전 임시 보관에 동의 → 회의 종료 후 분리 실행 | [pyannote Community-1](backend/diarization.py) 별도 설정, 최대 30분 |

자동 분리는 익명 라벨을 붙이고 사용자가 입력한 이름은 유지합니다. 원음은 기본적으로 파일에 저장하지 않습니다. 참여자와 전사 내용, 분석 결과는 로컬 SQLite에 평문으로 남습니다.

## Windows에서 시작하기

Python 3.11 x64, Node.js 22.12 이상, Git, Ollama를 준비합니다. 아래 명령은 음성 브랜치를 처음 받는 경우에 사용합니다.

```powershell
git clone --branch feature/audio https://github.com/hudadak/echo-note.git
cd echo-note
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

### 모델 준비

Ollama를 실행하고 필요한 모델만 내려받습니다. 기존 Whisper Turbo 캐시가 있으면 다운로드를 건너뛸 수 있습니다. 다른 위치에 모델이 있으면 `.env`의 `WHISPER_PATH`에 해당 폴더를 지정합니다.

```powershell
ollama pull qwen3:4b-instruct-2507-q4_K_M
.\.venv\Scripts\python.exe -c "from faster_whisper.utils import download_model; download_model('turbo', output_dir='models/turbo')"
```

### 실행

```powershell
.\start.cmd
```

[로컬 회의 화면](http://127.0.0.1:8000)을 열고 회의를 생성합니다. 마이크를 쓸 수 없으면 직접 입력으로 테스트합니다. 종료할 때는 터미널에서 Ctrl+C를 누릅니다.

| 증상 | 확인할 사항 |
| --- | --- |
| Build frontend first | 프로젝트 루트에서 npm 설치와 빌드 명령을 실행합니다. |
| 포트 오류 10048 | 8000번에서 기존 서버가 실행 중인지 확인합니다. |
| CUDA 라이브러리 오류 | [Windows 음성 설정](docs/audio.md)을 확인합니다. CPU로 실행하려면 `.env`에 `STT_DEVICE=cpu`, `STT_COMPUTE=int8`을 설정합니다. |
| 분석 실패 | `ollama list`에서 지정 모델을 확인하고 다시 분석을 누릅니다. |

## 테스트와 개발

```powershell
.\.venv\Scripts\python.exe -m unittest backend.test_core backend.test_voice -v
.\.venv\Scripts\python.exe -m backend.diagnose
```

[음성 테스트](backend/test_voice.py)는 모의 전사 결과로 일시정지와 종료 시 마지막 발언 처리, 화자 수정, 승인 확인을 검사합니다. 진단 명령은 로컬 Whisper와 Ollama 모델을 사용합니다. 실제 회의 환경에서는 한국어 인식 품질, GPU 동시 실행, 선택 모델의 재생과 화자 구분을 별도로 확인하세요.

개발 중에는 FastAPI와 Vite를 각각 실행할 수 있습니다. 웹 화면은 같은 PC에서만 사용하며, 회의 DB와 녹음, 내보내기 파일, 모델, 개인 환경 설정은 커밋에서 제외합니다.

```powershell
# 터미널 1
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --env-file .env
# 터미널 2
npm --prefix frontend run dev
```
