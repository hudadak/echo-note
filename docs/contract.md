# 공통 계약 v1

## Echo Note 확장

- POST /api/meetings/{id}/review는 종료 및 최종 분석 후 reviewed를 true로 기록한다. 항목이나 화자 수정 시 다시 검토 전으로 돌아간다. speaker 요청의 group=true는 같은 자동 화자 라벨 전체를 변경한다.

- POST /api/meetings/{id}/ask {text} → {ids}는 현재 회의 발언에서 최대 4개를 반환한다. 질문과 답변은 DB에 기록하지 않는다.
- GET /api/voice → {windows, diarization}. PATCH /api/meetings/{id}/transcripts/{segment}/speaker {text}는 개별 발언 라벨을 수정한다.
- POST /api/meetings/{id}/tts?approved=true {text}는 진행자 모드에서 현재 안내와 일치하는 텍스트만 로컬 WAV로 반환한다. 파일 재생 중에는 playback=true를 추가한다.
- POST /api/meetings/{id}/diarize?approved=true&speakers=2는 종료한 회의의 16kHz mono PCM16을 받는다. speakers 2~6은 실험적 음색 군집화, 0은 선택 설치한 로컬 pyannote다. 원음을 보관하지 않는다.
- Action에 deadline_history(이전·현재 기한과 근거 ID), proposed_deadline, proposal_ids를 추가했다. 자동 검증이 실패하면 구조화 출력과 요약을 단계별로 최대 한 번씩 재시도한다.

단일 로컬 FastAPI 프로세스. JSON UTF-8. 시간은 수집한 오디오 기준 ms, 일시정지 제외.
POST /api/meetings {title, participants:string[], agendas:string[], mode:silent|assistant|facilitator, consent:true}
GET /api/health, GET /api/meetings, GET 또는 PATCH /api/meetings/{id}. 이하 이 경로 기준.
POST /start, /stop, /retry. PATCH /mode {mode}, /action-items/{id}, /agendas/{id}, /decisions/{id}, /summary/{id} (변경 필드만).
GET /export?format=json|md. POST /notes {text} 수동 입력. GET /guide 진행자 호출.
WS /ws/meetings/{id}에서 audio_chunk는 헤더 없는 mono PCM16 LE 16000 Hz 이진 프레임, 512 samples 단위. 제어 JSON {type:pause|resume|stop}.
서버 JSON {type:meeting_status,meeting} 스냅샷으로 모든 목록 동기화. {type:status,status:string}, {type:error,message:string}.
Meeting = id, created_at, title, participants, mode, status(ready/live/paused/completed), transcripts, agendas, action_items, decisions, summary, suggestions, 분석 처리 위치 및 오류.
Transcript = {id,speaker,start_ms,end_ms,text}. 화자는 Unknown 또는 수동 입력.
분석 항목 공통 = {id,evidence_ids:string[],locked:boolean}. 수동 수정 시 잠금.
Agenda = title,status(NOT_DISCUSSED/IN_PROGRESS/RESOLVED)
Action = task,assignee?,deadline_raw?,deadline?,status(pending/done). ? 는 null 허용
Decision = topic,value,status(proposed/confirmed/superseded/conflict)
Summary = text
LLM 출력 {summary:{text:string,evidence_ids:string[]},operations:[{kind:agenda|action|decision,target_id:string|null,changes:object,evidence_ids:string[]}]}. 생성 ID는 서버 발급.

## 호출 순서와 이벤트
- GET /api/health의 whisper는 파일 존재, loaded는 프로세스 내 모델 로딩, ollama는 로컬 태그 목록 확인 결과다. 추론 성공 여부는 별도 진단한다.
- 회의 생성 후 WS 연결 → 마이크 권한 → POST /start → WS {"type":"resume"} → 오디오 전송 순서다. AudioContext가 장치 입력을 16 kHz로 리샘플링하고 AudioWorklet이 512개씩 부호 있는 16비트 정수로 양자화한다. 마지막 프레임은 0으로 채운다. 서버는 프레임당 정확히 1024바이트를 받아 float32로 변환한다.
- WS pause는 잔여 음성까지 확정한 다음 paused 상태를 보낸다. 재개는 POST /start와 WS resume을 반복한다. 녹음 소켓의 stop은 남은 큐를 비운 뒤 completed 상태와 최종 분석을 요청한다. 녹음 소켓이 없을 때 POST /stop을 사용한다. WS가 끊어지면 서버에 도착한 프레임만 처리한다. 한 회의는 한 소켓만 녹음할 수 있다.
- voice 이벤트의 status는 전사 중 또는 빈 문자열이다. status 이벤트는 분석 중 또는 빈 문자열이다. 세부 업데이트는 meeting_status 스냅샷으로 통합한다. audio_ms는 마지막 발언 또는 일시정지까지 확정된 오디오 길이다. 저장된 발언이 없으면 최종 AI 분석은 실행하지 않는다.
- PATCH /api/meetings/{id}는 title, participants, mode를 받는다. 항목 수정은 본문에 변경할 필드만 넣는다. 근거 수정은 evidence_ids 배열을 통째로 보낸다. id, locked, deadline은 읽기 전용이다. 담당자와 기한 삭제 시 null을 보낸다. 404는 대상 누락, 409는 상태 충돌, 422는 잘못된 입력, 503은 모델 시작 실패를 나타낸다.
- GET /api/meetings는 목록용 메타데이터를, 단건 조회와 JSON 내보내기는 전체 상태를 돌려준다. Markdown은 요약·안건·이전 결정·업무·확인 사항·발언을 포함한다. 서버 상세 스키마는 backend/schema.py, 화면 타입은 frontend/src/types.ts를 참조한다.

## 처리 및 검증
1. Silero v6의 h, c와 직전 64 samples를 연결별로 보존한다. 32ms 프레임에서 0.5 이상이면 발언으로 보고 최대 224ms 선행 음성을 붙인다. 512ms 침묵 또는 약 15초에 자른다. 발화 프레임 4개보다 짧으면 버린다. STT는 백그라운드 스레드와 직렬 잠금을 사용한다. 누적된 발언 큐는 15개에서 입력 대기로 전환한다.
2. 확정 발언마다 SQLite에 저장한다. 오디오 원본은 저장하지 않는다. 회의별 worker와 전체 LLM 잠금으로 한 번에 하나의 요청만 보낸다. cursor 이후 최대 10개, 직전 발언 최대 3개, 구조화 상태를 사용한다. 분석 중 신규 발언은 DB에 누적된다. 종료 시 전체 전사와 구조화 상태를 재검토한다.
3. Ollama /api/chat의 format에 Pydantic JSON Schema를 전달한다. 결과 복사본에서 필드·상태·대상 ID·실제 인용 ID를 검증한다. 담당자와 기한 원문이 인용 발언에 없으면 채택하지 않는다. 절대 날짜와 시간이 명시된 ISO 형식만 정규화한다. 명시적인 결론을 나타내는 표현이 없으면 제안 또는 논의 중으로 내린다. 같은 주제의 확정값이 달라졌지만 변경 표현이 없으면 충돌로 표시한다.
4. 파싱이나 검증 실패 시 단계별로 1회 재시도한다. 변경 목록이 유효하고 요약만 빠졌거나 잘못되면 요약과 근거만 다시 요청한다. 둘 다 검증된 뒤 함께 저장한다. 실패한 결과는 반영하지 않는다. 수동 수정과 겹치면 새 상태에서 다시 분석한다. 수동 수정은 잠금 처리한다. 누락 정보는 상태로부터 계산하므로 미논의 안건에 근거가 없을 수도 있다.
