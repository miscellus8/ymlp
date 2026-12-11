; ---------------------------------------------------------------
; 설치 프로그램 추가 단계
;  1) 설치 폴더 선택 뒤에 "바로가기 만들기" 선택 화면 (바탕화면 / 시작 메뉴)
;  2) 제거 시작 화면에서 설정/로그인/캐시(AppData)를 지울지 미리 체크
; ---------------------------------------------------------------
!include nsDialogs.nsh
!include LogicLib.nsh

Var ytmDesktopChk
Var ytmStartChk
Var ytmDesktop
Var ytmStart
Var ytmDelChk
Var ytmDelData

!macro customInit
  ; 바로가기는 기본적으로 체크하지 않음
  StrCpy $ytmDesktop 0
  StrCpy $ytmStart 0
!macroend

; 제거 프로그램 첫 화면: 데이터를 함께 지울지 미리 선택 (기본값: 데이터 보관)
!macro customUnWelcomePage
  UninstPage custom un.ytmDataPageCreate un.ytmDataPageLeave
!macroend

!macro customPageAfterChangeDir
  Page custom ytmShortcutPageCreate ytmShortcutPageLeave
!macroend

!macro customInstall
  ${If} $ytmDesktop == ${BST_CHECKED}
    CreateShortCut "$DESKTOP\YTM Lyrics Player.lnk" "$INSTDIR\YTM Lyrics Player.exe" "" "$INSTDIR\YTM Lyrics Player.exe" 0
  ${EndIf}
  ${If} $ytmStart == ${BST_CHECKED}
    CreateShortCut "$SMPROGRAMS\YTM Lyrics Player.lnk" "$INSTDIR\YTM Lyrics Player.exe" "" "$INSTDIR\YTM Lyrics Player.exe" 0
  ${EndIf}
!macroend

!macro customUnInstall
  Delete "$DESKTOP\YTM Lyrics Player.lnk"
  Delete "$SMPROGRAMS\YTM Lyrics Player.lnk"
  ; 제거 시작 화면에서 체크한 경우에만 저장된 데이터를 삭제 (조용한 제거/업데이트 때는 항상 보관)
  ${If} $ytmDelData == ${BST_CHECKED}
    RMDir /r "$APPDATA\YTM Lyrics Player"
    RMDir /r "$APPDATA\ytm-lyrics-player"
  ${EndIf}
!macroend

; 바로가기 선택 화면은 설치 화면에서만 필요합니다 (삭제 프로그램에는 포함하지 않음)
!ifndef BUILD_UNINSTALLER
Function ytmShortcutPageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateCheckbox} 0 6u 100% 12u "바탕화면에 바로가기 만들기"
  Pop $ytmDesktopChk
  ${NSD_CreateCheckbox} 0 24u 100% 12u "시작 메뉴에 바로가기 만들기"
  Pop $ytmStartChk
  ${If} $ytmDesktop == ${BST_CHECKED}
    ${NSD_Check} $ytmDesktopChk
  ${EndIf}
  ${If} $ytmStart == ${BST_CHECKED}
    ${NSD_Check} $ytmStartChk
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function ytmShortcutPageLeave
  ${NSD_GetState} $ytmDesktopChk $ytmDesktop
  ${NSD_GetState} $ytmStartChk $ytmStart
FunctionEnd
!endif

!ifdef BUILD_UNINSTALLER
Function un.ytmDataPageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "YTM Lyrics Player를 제거합니다."
  Pop $0
  ${NSD_CreateCheckbox} 0 30u 100% 12u "저장된 데이터를 함께 삭제합니다(설정, 로그인 정보, 캐시 등)"
  Pop $ytmDelChk
  ${If} $ytmDelData == ${BST_CHECKED}
    ${NSD_Check} $ytmDelChk
  ${EndIf}
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:제거"
  nsDialogs::Show
FunctionEnd

Function un.ytmDataPageLeave
  ${NSD_GetState} $ytmDelChk $ytmDelData
FunctionEnd
!endif
