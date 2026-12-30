# Echo Note 음성 기능

README의 설치 절차를 따라 Python 의존성을 설치하고 npm --prefix frontend ci 및 npm --prefix frontend run build를 실행한다. 이 브랜치에는 빌드 결과물, 모델, 가상환경이 포함되지 않는다.

## 실행
1. 프로젝트 폴더의 start.cmd를 실행한다.
2. http://127.0.0.1:8000 을 연다.
3. 회의 생성 후 동의를 확인하고 입력 장치를 선택한다. 권한 허용 전에는 기본 마이크만 보일 수 있다. 일시정지 후 장치를 바꿀 수 있다.
4. 마이크를 쓰지 못하면 직접 입력으로 회의를 진행한다. 팀원 분석은 Ollama의 qwen3:4b-instruct-2507-q4_K_M 모델이 필요하다.
5. 화자 지정 버튼으로 해당 발언 이름을 바꾼다. 전사 ID와 시간은 유지된다. 변경은 저장과 내보내기에 반영되며 기존 분석을 재작성하지 않는다.

## Windows 환경 설정
VS Code에서 Python 3.11 가상환경를 활성화한 터미널로 통합본 폴더에서 .\start.cmd 실행. 새 PC라면 README의 Python 설치 명령을 사용한다. Windows CUDA 12에서 cuBLAS가 없으면 해당 환경에서 python -m pip install nvidia-cublas-cu12 실행. GPU를 사용할 수 없으면 .env에서 STT_DEVICE=cpu, STT_COMPUTE=int8로 바꾼다.
기본 models/turbo 폴더가 없으면 현재 사용자 Hugging Face 캐시의 Turbo 모델을 탐색한다. 캐시가 없으면 README의 모델 준비 절차를 따른다. 가중치와 가상환경은 ZIP에 포함하지 않는다.

## 음성 진행
진행자 모드 → 진행 상황 안내 → 녹음 중이면 일시정지 → 승인하고 읽기 → 재생 후 녹음 재개. 음성 중지 버튼으로 재생을 취소한다. 사용자가 직접 재개해야 안내 목소리가 회의에 들어가지 않는다. 기본은 브라우저에 등록된 로컬 한국어 음성만 사용한다. 없으면 텍스트로 안내한다.
MeloTTS 사용 시 별도 가상환경에 한국어 모델과 의존성을 미리 준비한 후 .env의 MELO_PYTHON에 해당 python.exe 절대 경로를 입력한다. 합성은 CPU에서 실행하고 임시 WAV는 응답 준비 후 제거한다. 재생을 취소해도 서버의 합성은 끝까지 진행될 수 있다.

## 자동 화자 분리
기본은 비활성화다. 별도 환경에 pyannote.audio 4.x와 FFmpeg를 설치하고 접근 승인을 받은 Community-1의 전체 로컬 모델 폴더를 준비한다. .env에 DIARIZATION_PYTHON과 DIARIZATION_MODEL을 지정하고 서버를 다시 시작한다. 경로는 C:/경로/처럼 적는다.
회의 시작 전 임시 보관에 동의하면 이 탭 메모리에 PCM을 최대 30분 유지한다. 종료 후 같은 화면에서 자동 화자 분리 실행 또는 임시 음성 삭제를 선택한다. 화면 이동이나 새로고침 시 사라진다. 수동 지정한 화자는 덮어쓰지 않는다. 자동 라벨은 실명이 아니다. 겹쳐 말한 경우 한 발언에 가장 오래 겹치는 한 화자만 배정한다.

## 검사
프로젝트 루트에서 python -m unittest backend.test_core backend.test_voice -v 실행.
브라우저 → PCM → VAD → Whisper → 팀원 회의 저장소 순으로 동작한다. Python 마이크와 별도 서버는 사용하지 않는다.
실제 두 명의 발언, Ollama 동시 실행, 한국어 합성 및 자동 화자 모델은 발표 전에 실환경에서 확인한다.
