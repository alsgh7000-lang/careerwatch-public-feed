# CareerWatch 무료 공고 갱신

등록된 기업의 공개 채용 공고를 GitHub Actions에서 매시 13분과 43분에 확인하고, GitHub Pages의 watch.json에 게시합니다. 예약 실행은 지연될 수 있습니다. 전체 출처 조회에 실패하면 기존 게시본을 유지합니다. 수집 기록은 Actions 캐시에 저장하며 캐시가 사라지면 첫 조회부터 다시 시작합니다.

1. 이 폴더만 GitHub 공개 저장소에 올립니다. 작업 PC 앱 프로젝트, Firebase 설정, 개인 관심 조건, 수집 기록은 업로드하지 않습니다.
2. 저장소 Settings → Pages → Build and deployment에서 Source를 GitHub Actions로 선택합니다.
3. Actions → Publish public job feed → Run workflow를 실행합니다. Pages 주소의 watch.json에서 checkedAt과 jobs를 확인합니다.
4. Expo의 preview 환경에 EXPO_PUBLIC_CAREER_WATCH_FEED_URL을 https://계정.github.io/저장소/watch.json 형식으로 등록합니다. 작업 PC Expo 프로젝트에서 cloud-preview 프로필로 APK를 새로 만듭니다.
5. 작업 PC 전원을 끄고 안드로이드폰에서 모바일 데이터로 실제 공고 검색과 원문 링크를 검증합니다.

이 단계에서는 휴대폰 푸시 알림을 활성화하지 않습니다. 공개 저장소에서 활동이 오래 없으면 GitHub가 예약 실행을 비활성화할 수 있습니다.
