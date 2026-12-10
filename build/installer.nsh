; 제어판/설정의 '앱 제거'에서 실행되는 삭제 프로그램에 추가되는 단계입니다.
; 설정/로그인/캐시가 들어 있는 AppData 폴더를 지울지 사용자에게 묻습니다.
; 자동 업데이트 등 조용한 삭제(/S)에서는 묻지 않고 데이터를 그대로 둡니다.
!macro customUnInstall
  ${ifNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "저장된 설정, 로그인 정보, 캐시도 함께 삭제할까요?$\r$\n$\r$\n[예] 모두 삭제 (로그인 정보 포함)$\r$\n[아니요] 프로그램만 삭제하고 데이터는 보관" IDNO ytmKeepData
      RMDir /r "$APPDATA\YTM Lyrics Player"
      RMDir /r "$APPDATA\ytm-lyrics-player"
    ytmKeepData:
  ${endIf}
!macroend
