# Echo Note | 브라우저 실행본

[공개 시연](https://echo-note-seong121.vercel.app/) · [두 버전 비교](../README.md)

## 자동으로 질문하는 상황

진행자 모드에서 기본으로 켜집니다. 음성 전사와 직접 입력에 같은 규칙을 적용합니다.

| 회의에서 나온 말 | 확인하는 내용 |
| --- | --- |
| 발표 자료는 오후 5시까지 준비하자. | 담당자가 없으면 누가 맡을지 묻습니다. |
| 다혜가 보고서를 작성하자. | 참가자에 다혜가 등록되어 있고 기한이 없으면 마감일을 묻습니다. |
| 기획서를 작성하자. | 담당자와 마감 기한을 함께 확인합니다. |
| 회의를 마무리하자. | 미결 안건이 있으면 진행 중인 안건부터 확인합니다. |

발언 등록 후 약 1.6초를 기다립니다. 발화나 전사가 이어지면 재생을 미루고, 질문 직전에 부족한 정보가 채워졌는지 확인합니다. 같은 회의 화면에서 같은 질문은 반복하지 않습니다. 안내 사이에 최소 12초를 두며 20초가 지난 대기 질문은 버립니다.

**음성 중지**로 현재 안내를 취소할 수 있습니다. 자동 개입을 꺼도 수동 안내는 사용할 수 있습니다. 로컬 한국어 음성이 없으면 화면에서 질문을 확인하세요.

## 개발과 빌드

Node.js 22.12 이상을 사용합니다. 저장소 루트에서 실행합니다.

```sh
cd vercel-app
npm ci --ignore-scripts
npm test
npm run dev
```

프로덕션 빌드는 같은 폴더에서 `npm run build`로 만듭니다. 개발 및 빌드 전에 [준비 스크립트](scripts/prepare-ort.mjs)가 ONNX Runtime Web의 WASM과 실행 모듈을 설치된 패키지에서 public 폴더로 복사합니다.

| Vercel 설정 | 값 |
| --- | --- |
| Root Directory | `vercel-app` |
| Framework Preset | Vite |
| Install Command | `npm ci --ignore-scripts` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

마이크 권한은 HTTPS 또는 localhost에서 허용하세요. 처음 녹음할 때 Hugging Face에서 다국어 Whisper Tiny를 내려받습니다. 전사와 키워드 분석은 브라우저에서 실행됩니다. 원음 파일을 저장하지 않으며 회의 내용은 이 브라우저에 남습니다. 공용 기기에서는 결과를 내보내고 사이트 데이터를 삭제하세요.

## 코드 안내

| 파일 | 담당 기능 |
| --- | --- |
| [facilitator.ts](src/facilitator.ts) | 누락 정보 판단, 질문 대기와 취소, 음성 재생 |
| [browser.ts](src/browser.ts) | 발언 구간 분할, 업무 추출, 후속 답변 반영, 회의 저장 |
| [audio.ts](src/audio.ts) · [pcm.js](public/pcm.js) | 마이크 입력 제어, 16 kHz 모노 PCM 변환 |
| [speech.worker.ts](src/speech.worker.ts) | 별도 작업 스레드에서 한국어 전사 |
| [main.tsx](src/main.tsx) · [Voice.tsx](src/Voice.tsx) | 자동 개입 스위치, 근거 표시, 수동 안내 |

## 검증 범위

자동 테스트는 질문 생성 규칙을 검사합니다. 공개 시연 페이지에서는 모의 전사와 음성 API로 자동 질문, 질문 취소, 마이크 중단과 재개, 자동 개입 해제를 확인했습니다. 실제 한국어 발음과 브라우저별 재생 동작은 시연 기기에서 확인하세요. 이름을 언급한 사람과 실제 담당자가 다를 수 있으므로 원문을 검토하세요.
