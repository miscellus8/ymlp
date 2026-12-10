; ---------------------------------------------------------------
; 설치 프로그램 추가 단계
;  1) 설치 폴더 선택 뒤에 "바로가기 만들기" 선택 화면 (바탕화면 / 시작 메뉴)
;  2) 삭제 시 설정/로그인/캐시(AppData)를 지울지 질문
; ---------------------------------------------------------------
!include nsDialogs.nsh
!include LogicLib.nsh

Var ytmDesktopChk
Var ytmStartChk
Var ytmDesktop
Var ytmStart

!macro customInit
  StrCpy $ytmDesktop ${BST_CHECKED}
  StrCpy $ytmStart ${BST_CHECKED}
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
  ${ifNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "저장된 설정, 로그인 정보, 캐시도 함께 삭제할까요?$\r$\n$\r$\n[예] 모두 삭제 (로그인 정보 포함)$\r$\n[아니요] 프로그램만 삭제하고 데이터는 보관" IDNO ytmKeepData
      RMDir /r "$APPDATA\YTM Lyrics Player"
      RMDir /r "$APPDATA\ytm-lyrics-player"
    ytmKeepData:
  ${endIf}
!macroend

; 바로가기 선택 화면은 설치 화면에서만 필요합니다 (삭제 프로그램에는 포함하지 않음)
!ifndef BUILD_UNINSTALLER
Function ytmShortcutPageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "만들 바로가기를 선택하세요."
  Pop $0
  ${NSD_CreateCheckbox} 0 30u 100% 12u "바탕화면에 바로가기 만들기"
  Pop $ytmDesktopChk
  ${NSD_CreateCheckbox} 0 48u 100% 12u "시작 메뉴에 바로가기 만들기 (시작 메뉴에서 우클릭하면 '시작 화면에 고정' 가능)"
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
