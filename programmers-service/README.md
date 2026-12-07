# 프로그래머스 발행 연결

블로그의 **한국사 퀴즈 → 바로 아래 프로그래머스 풀이 기록**에서 날짜와 문제를 입력하고 **GitHub 인증 후 발행**을 누릅니다. 같은 난이도는 입력 순서를 유지하고, 게시 날짜는 한국 시간 기준 오늘로 시작합니다. 발행 화면은 GitHub 인증을 왕복하는 동안 같은 탭의 sessionStorage에 초안을 보관합니다.

## 최초 연결

1. [GitHub App 생성](https://github.com/settings/apps/new)에서 Homepage URL에 `https://orbit3230.github.io`, Callback URL에 `https://orbit3230-programmers.orbit3230.workers.dev/callback`을 입력합니다. Webhook의 Active를 해제하고 Repository permissions의 Contents만 Read and write로 설정합니다. 설치 범위는 Only on this account로 선택합니다.
2. 앱의 Install App에서 Only select repositories를 선택하고 `orbit3230.github.io`에 설치합니다. 앱의 General에서 Client ID를 확인하고 Client Secret을 생성합니다.
3. Cloudflare 대시보드에서 Workers & Pages → Create → Import a repository로 블로그 저장소를 선택합니다. Worker 이름은 `orbit3230-programmers`, 루트 디렉터리는 `programmers-service`, 프로덕션 브랜치는 `master`입니다. 빌드 명령은 `true`로 설정하고 배포 명령은 `npx wrangler deploy`를 사용합니다. 저장소 연동 대신 이 디렉터리에서 소유자 계정으로 `npx wrangler login` 후 `npx wrangler deploy`를 실행해도 됩니다.
4. 배포한 Worker의 Production → Settings → Variables and Secrets에 `GITHUB_CLIENT_ID`(Text), `GITHUB_CLIENT_SECRET`(Secret)을 추가하고 Deploy를 누릅니다. CLI에서는 이 디렉터리에서 `npx wrangler secret put GITHUB_CLIENT_ID`와 `npx wrangler secret put GITHUB_CLIENT_SECRET`으로 각각 등록할 수 있습니다. 비밀값은 대화나 저장소에 올리지 않습니다.
5. 블로그의 작성 페이지를 열고 마크다운 미리보기를 확인합니다. 첫 실제 발행 시 GitHub에서 앱을 승인합니다. 저장 완료 후 GitHub 파일 링크와 기존 Pages 워크플로의 배포 결과를 확인할 수 있습니다.

Worker는 PKCE 검증을 포함한 GitHub App 사용자 인증 코드를 교환하고 GitHub의 `/user`가 반환한 소유자 ID를 확인한 뒤 파일을 생성합니다. 액세스 토큰은 Worker의 해당 요청 내에서만 사용합니다. 별도 DB, 앱 비공개 키, 설치 토큰은 필요하지 않습니다. 같은 경로에 다른 글이 있으면 원본을 보존하고 충돌을 알립니다.

## 검증

저장소 루트에서 `node --test programmers-service/publisher.test.mjs`를 실행합니다.
