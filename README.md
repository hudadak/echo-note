# Echo Note · 로컬 AI 회의 도우미

한 대의 PC에서 마이크, 한국어 전사, 근거 검토, 회의록을 연결하는 소규모 회의용 MVP. 제품명은 임시다. 브라우저와 FastAPI 모두 워크스테이션에서 실행한다. 서버를 LAN이나 인터넷에 노출하지 않는다.

## Windows 빠른 설치

프로젝트 루트의 PowerShell에서 실행한다. Python 3.11 x64, Node 22.12 이상, Git, Ollama가 필요하다. 먼저 Ollama 데스크톱을 시작한다. 모델 및 패키지 다운로드에만 인터넷 연결이 필요하다. 기존 NVIDIA 드라이버와 Toolkit은 유지한다.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
if (!(Test-Path .env)) { Copy-Item .env.example .env }
ollama pull qwen3:4b-instruct-2507-q4_K_M
.\.venv\Scripts\python.exe -c "from faster_whisper.utils import download_model; download_model('turbo', output_dir='models/turbo')"
```

이미 받은 Whisper CT2 폴더가 있다면 마지막 단계 대신 .env의 WHISPER_PATH를 해당 폴더로 지정한다. model.bin, config.json, tokenizer.json, vocabulary.json, preprocessor_config.json을 함께 둔다. Silero v6 ONNX는 faster-whisper에 포함된다. 가중치와 실제 회의 자료는 저장소에 포함하지 않는다.

## 실행 및 점검

```powershell
nvidia-smi
ollama list
.\.venv\Scripts\python.exe -m backend.diagnose
.\start.cmd
```

[http://127.0.0.1:8000](http://127.0.0.1:8000)을 Chrome 또는 Edge에서 연다. Ctrl+C로 종료한다. start.cmd는 .env를 읽어 단일 Uvicorn 프로세스를 실행한다. 진단 명령은 자체 프로세스에서 실행하므로 서버의 첫 녹음 때 Whisper를 다시 불러온다. 녹음 시작 후 ‘듣는 중’ 표시를 기다린다.

- 진단은 cublas64_12.dll, cublasLt64_12.dll, cudnn64_9.dll 로딩과 실제 무음 추론, 한국어 예문 기반 로컬 Qwen 스키마 검증을 수행한다. DLL 오류 시 NVIDIA의 CUDA 12용 cuBLAS와 cuDNN 9 런타임 bin 경로만 현재 PowerShell의 PATH에 추가한 뒤 재시도한다. 드라이버나 기존 CUDA를 제거하지 않는다.
- 기본값은 cuda, int8_float16, VAD 0.5, 한국어, beam 1, temperature 0이다. GPU가 없다면 .env에서 STT_DEVICE=cpu, STT_COMPUTE=int8로 바꿀 수 있다. CPU 모드는 지연이 클 수 있다. Ollama GPU 사용 여부는 분석 중 ollama ps로 별도 확인한다. 외부 프록시를 쓰지 않으며 Ollama 주소와 태그는 backend/analysis.py에 한정했다. 지원 버전에서는 OLLAMA_NO_CLOUD=1로 Ollama를 시작할 것을 권장한다.
- 개발 시 루트에서 가상환경 활성화 후 python -m uvicorn backend.main:app --env-file .env 를 실행한다. 별도 창에서 npm --prefix frontend run dev를 실행하면 Vite가 REST와 WS를 같은 로컬 서버에 전달한다. 프로덕션 정적 파일은 npm 빌드 후 서버 재시작 시 반영된다.
- 동일 DB에 여러 서버를 띄우지 않는다. 기본 meetings.sqlite에는 참가자, 전사, 분석이 평문으로 저장된다. 원음은 메모리에서 처리한다. 동의 확인 후 사용하고 개인 PC 접근 권한과 백업·내보내기 파일을 관리한다. 설치 후 네트워크를 끊고 사용 가능하다.

## 사용법

1. 새 회의에서 제목, 참가자(Enter 또는 쉼표), 안건, 모드를 설정하고 참여자 동의를 확인한다. 회의 시작 후 녹음 시작을 눌러 마이크 권한을 허용한다. 별도 장치 선택은 브라우저 설정을 사용한다.
2. 잠시 쉬어 말하면 발언이 확정된다. 직접 입력도 같은 모델로 처리한다. 기록 모드는 화면 제안을 숨기고, 어시스턴트는 누락 정보를 표시한다. 진행자에서는 진행 상황 안내를 눌러 현재 안건과 다음 확인 사항을 본다. 이 안내는 검증된 상태를 이용한 규칙 기반 텍스트다.
3. 분석 결과의 근거 링크를 눌러 발언으로 이동한다. 연필로 필드와 근거를 수정하면 이후 AI 수정에서 해당 항목이 잠긴다. 불확실한 담당자와 기한은 비워 둔다.
4. 종료하면 남은 음성이 처리된다. 최종 분석 완료를 확인한 뒤 Markdown 또는 JSON을 저장한다. 분석 중 내보내기는 그 시점의 중간 결과다. 분석 실패 시 원문은 남는다. Ollama 복구 후 다시 분석을 누른다. 회의 기록에서 제목으로 검색하고 다시 열 수 있다.

## 검증 및 팀 개발

가상환경에서 python -m unittest backend.test_core -v, npm --prefix frontend run build를 실행한다. 실행 중인 서버에 동의받은 로컬 파일을 보내려면 python -m backend.probe --consent 파일경로.wav 를 실행한다. 실제 시험 회의가 DB에 생성된다. 전사 구간별 RTF는 서버 로그에, WebSocket 수신 지연은 시험 콘솔에 출력된다.

- [API·데이터 계약](docs/contract.md)
- [실행 결과 및 한계](docs/verification.md)
- [발표 리허설](docs/demo.md)

GitHub는 hudadak 내 비공개 단일 저장소를 권장한다. 이름 확정 후 빈 원격에 연결한다. main은 발표 가능 상태로 유지하고 feature/audio와 feature/analysis에서 각각 작업한다. 음성 담당은 backend/audio.py, frontend/src/audio.ts, frontend/public/pcm.js를, 분석 담당은 backend/analysis.py, backend/schema.py를 주로 맡는다. 공통 계약, 서버와 UI 변경은 다른 한 명이 PR에서 검토한다. .env, 음성, 모델, 회의 DB, 내보낸 파일을 올리지 않는다. 현재 원격 생성이나 push는 수행하지 않았다.
