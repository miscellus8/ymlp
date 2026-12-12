; YTM Lyrics Player 패치 설치 파일 (scripts/make-patch.js 가 값을 채워서 컴파일합니다)
; resources\app.asar 한 파일만 교체합니다. 설정/로그인/청취 시간 기록(사용자 데이터 폴더)은 건드리지 않습니다.
Unicode true
SetCompressor /SOLID lzma
!define APP_NAME "YTM Lyrics Player"
!define APP_EXE "YTM Lyrics Player.exe"
!define PATCH_VERSION "__PATCH_VERSION__"
!define V8_SIZE "__V8_SIZE__"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall"

!include "MUI2.nsh"
!include "LogicLib.nsh"

Name "${APP_NAME} ${PATCH_VERSION}"
OutFile "__OUT_FILE__"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
BrandingText "${APP_NAME} ${PATCH_VERSION}"
ShowInstDetails show

Var FoundDir
Var UninstRoot
Var UninstKey

; 화면 문구 (한국어 1042 / English 1033). 윈도 표시 언어에 맞는 쪽이 자동으로 선택됩니다.
LangString T_UPDATE 1042 "${PATCH_VERSION} 업데이트"
LangString T_UPDATE 1033 "update ${PATCH_VERSION}"
LangString T_WELCOME 1042 "이 업데이트는 ${APP_NAME}를 ${PATCH_VERSION} 버전으로 올립니다.$\r$\n$\r$\n바뀐 파일만 교체하므로 설정, 로그인, 청취 시간 기록은 그대로 유지됩니다.$\r$\n$\r$\n계속하기 전에 ${APP_NAME}를 종료해 주세요. (트레이 아이콘 우클릭 → 종료)"
LangString T_WELCOME 1033 "This update upgrades ${APP_NAME} to version ${PATCH_VERSION}.$\r$\n$\r$\nOnly the changed file is replaced, so your settings, sign-in and listening time are kept.$\r$\n$\r$\nPlease quit ${APP_NAME} before continuing. (Right-click the tray icon, then Exit)"
LangString T_DIRTOP 1042 "설치된 ${APP_NAME} 폴더입니다. 다른 곳에 설치했다면 [찾아보기]로 그 폴더를 선택하세요."
LangString T_DIRTOP 1033 "This is the folder where ${APP_NAME} is installed. If you installed it elsewhere, click Browse and choose that folder."
LangString T_FINISH 1042 "업데이트가 끝났습니다."
LangString T_FINISH 1033 "The update is complete."
LangString M_NOTFOUND 1042 "선택한 폴더에서 ${APP_NAME}를 찾을 수 없습니다. 설치된 폴더를 선택해 주세요."
LangString M_NOTFOUND 1033 "${APP_NAME} was not found in the selected folder. Please choose the folder where it is installed."
LangString M_ELECTRON 1042 "설치된 버전과 프로그램 구성이 달라 이 패치를 적용할 수 없습니다.$\r$\n전체 설치 파일(YTM_Lyrics_Player_Setup.exe)로 업데이트해 주세요."
LangString M_ELECTRON 1033 "The installed program is built differently, so this patch cannot be applied.$\r$\nPlease update with the full installer (YTM_Lyrics_Player_Setup.exe)."
LangString M_RUNNING 1042 "${APP_NAME}가 실행 중이거나 파일을 바꿀 수 없습니다.$\r$\n프로그램을 종료한 뒤 [다시 시도]를 눌러 주세요. (트레이 아이콘 우클릭 → 종료)"
LangString M_RUNNING 1033 "${APP_NAME} is running or the file cannot be replaced.$\r$\nPlease quit the program, then click Retry. (Right-click the tray icon, then Exit)"
LangString M_FAIL 1042 "파일을 쓰지 못해 업데이트를 취소했습니다. 이전 상태로 되돌렸습니다."
LangString M_FAIL 1033 "Could not write the file, so the update was cancelled. The previous version was restored."


!define MUI_ICON "__ICON_FILE__"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "${APP_NAME} $(T_UPDATE)"
!define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME)"
!define MUI_DIRECTORYPAGE_TEXT_TOP "$(T_DIRTOP)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH)"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "Korean"
!insertmacro MUI_LANGUAGE "English"

; 설치된 프로그램 찾기: 제거 목록(레지스트리)에서 이름이 같은 항목의 설치 위치를 읽음
!macro SCAN ROOT TAG
  StrCpy $R0 0
  ${Do}
    ${If} $FoundDir != ""
      ${Break}
    ${EndIf}
    EnumRegKey $R1 ${ROOT} "${UNINST}" $R0
    ${If} $R1 == ""
      ${Break}
    ${EndIf}
    IntOp $R0 $R0 + 1
    ReadRegStr $R2 ${ROOT} "${UNINST}\$R1" "DisplayName"
    ${If} $R2 == "${APP_NAME}"
      ReadRegStr $R3 ${ROOT} "${UNINST}\$R1" "InstallLocation"
      ${If} $R3 != ""
        ${If} ${FileExists} "$R3\${APP_EXE}"
          StrCpy $FoundDir "$R3"
          StrCpy $UninstRoot "${TAG}"
          StrCpy $UninstKey "$R1"
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${Loop}
!macroend

Function .onInit
  StrCpy $FoundDir ""
  StrCpy $UninstRoot ""
  StrCpy $UninstKey ""
  !insertmacro SCAN HKCU "CU"
  !insertmacro SCAN HKLM "LM"
  ${If} $FoundDir != ""
    StrCpy $INSTDIR "$FoundDir"
  ${EndIf}
FunctionEnd

; 폴더 선택 화면: 프로그램이 실제로 있는 폴더만 다음으로 진행
Function .onVerifyInstDir
  ${IfNot} ${FileExists} "$INSTDIR\${APP_EXE}"
  ${OrIfNot} ${FileExists} "$INSTDIR\resources\app.asar"
    Abort
  ${EndIf}
FunctionEnd

Section "Patch"
  ; 조용한 설치(/S) 등으로 폴더 확인을 건너뛴 경우에도 한 번 더 확인
  ${IfNot} ${FileExists} "$INSTDIR\resources\app.asar"
    MessageBox MB_OK|MB_ICONSTOP "$(M_NOTFOUND)"
    Abort
  ${EndIf}

  ; 설치된 프로그램 구성(Electron)이 이 패치를 만들 때와 같은지 확인: 다르면 전체 설치 파일을 쓰도록 안내
  ClearErrors
  FileOpen $0 "$INSTDIR\v8_context_snapshot.bin" r
  ${IfNot} ${Errors}
    FileSeek $0 0 END $1
    FileClose $0
    ${If} $1 != ${V8_SIZE}
      MessageBox MB_OK|MB_ICONSTOP "$(M_ELECTRON)"
      Abort
    ${EndIf}
  ${EndIf}

  ; 기존 app.asar 를 옆으로 옮김 (실행 중이면 옮길 수 없으므로 종료를 안내하고 다시 시도)
  ; (프로그램이 스스로 업데이트하며 /S 로 실행한 조용한 모드에서는 프로그램이 완전히 종료될 때까지 최대 약 20초 기다림)
  StrCpy $R9 0
  retry:
  ClearErrors
  Delete "$INSTDIR\resources\app.asar.old"
  Rename "$INSTDIR\resources\app.asar" "$INSTDIR\resources\app.asar.old"
  ${If} ${Errors}
    ${If} ${Silent}
      IntOp $R9 $R9 + 1
      ${If} $R9 < 40
        Sleep 500
        Goto retry
      ${EndIf}
      Abort
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(M_RUNNING)" IDRETRY retry
    Abort
  ${EndIf}

  ; 새 app.asar 쓰기 (실패하면 원래 파일로 되돌림)
  SetOutPath "$INSTDIR\resources"
  ClearErrors
  File "__ASAR_FILE__"
  ${If} ${Errors}
  ${OrIfNot} ${FileExists} "$INSTDIR\resources\app.asar"
    Delete "$INSTDIR\resources\app.asar"
    Rename "$INSTDIR\resources\app.asar.old" "$INSTDIR\resources\app.asar"
    MessageBox MB_OK|MB_ICONSTOP "$(M_FAIL)"
    Abort
  ${EndIf}
  Delete "$INSTDIR\resources\app.asar.old"

  ; Windows 앱 목록에 표시되는 버전 갱신 (설치 목록에서 찾은 경우에만)
  ${If} $UninstKey != ""
    ${If} $UninstRoot == "LM"
      WriteRegStr HKLM "${UNINST}\$UninstKey" "DisplayVersion" "${PATCH_VERSION}"
    ${Else}
      WriteRegStr HKCU "${UNINST}\$UninstKey" "DisplayVersion" "${PATCH_VERSION}"
    ${EndIf}
  ${EndIf}
  DetailPrint "app.asar -> ${PATCH_VERSION}"
SectionEnd

; 조용한 모드(프로그램의 자동 업데이트)에서는 끝나면 프로그램을 다시 실행
Function .onInstSuccess
  ${If} ${Silent}
    Exec '"$INSTDIR\${APP_EXE}"'
  ${EndIf}
FunctionEnd
