Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "1.0.0"
!endif

Name "GameLoot"
Caption "GameLoot ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\GameLoot"
InstallDirRegKey HKCU "Software\GameLoot" "InstallDir"
BrandingText "GameLoot ${VERSION}"
ShowInstDetails nevershow

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1025 "ProductName" "GameLoot"
VIAddVersionKey /LANG=1025 "FileDescription" "GameLoot Setup"
VIAddVersionKey /LANG=1025 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1025 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1025 "LegalCopyright" "Ryanathlawi - GPL-3.0"
VIAddVersionKey /LANG=1025 "CompanyName" "Ryanathlawi"

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\GameLoot"

!define MUI_ICON "${STAGE}\app\icon.ico"
!define MUI_UNICON "${STAGE}\app\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "أهلًا بك في GameLoot"
!define MUI_WELCOMEPAGE_TEXT "GameLoot يجمع لك الألعاب المجانية من Epic وSteam وGOG وIndieGala وPrime Gaming تلقائيًا.$\r$\n$\r$\nالتثبيت لحسابك فقط ولا يحتاج صلاحيات مدير.$\r$\n$\r$\nاضغط التالي للمتابعة."
!define MUI_FINISHPAGE_RUN "$INSTDIR\GameLoot.exe"
!define MUI_FINISHPAGE_RUN_TEXT "شغّل GameLoot الآن"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${STAGE}\LICENSE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"

Var IsUpdate

!macro CloseGameLoot
  nsExec::Exec 'taskkill /im gameloot-engine.exe /t'
  Sleep 1500
  nsExec::Exec 'taskkill /f /im gameloot-engine.exe /t'
  Sleep 800
!macroend

Function .onInit
  StrCpy $IsUpdate "0"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/UPDATE" $R1
  IfErrors +2 0
    StrCpy $IsUpdate "1"
FunctionEnd

Section "GameLoot" SecMain
  SetOutPath "$INSTDIR"
  !insertmacro CloseGameLoot

  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\extension"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\runtime"

  File /r "${STAGE}\*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\GameLoot" "InstallDir" "$INSTDIR"

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "GameLoot"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Ryanathlawi"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\GameLoot.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"

  StrCmp $IsUpdate "1" +5 0
    CreateDirectory "$SMPROGRAMS\GameLoot"
    CreateShortcut "$SMPROGRAMS\GameLoot\GameLoot.lnk" "$INSTDIR\GameLoot.exe" "" "$INSTDIR\GameLoot.exe" 0
    CreateShortcut "$SMPROGRAMS\GameLoot\إزالة GameLoot.lnk" "$INSTDIR\Uninstall.exe"
    CreateShortcut "$DESKTOP\GameLoot.lnk" "$INSTDIR\GameLoot.exe" "" "$INSTDIR\GameLoot.exe" 0

  StrCmp $IsUpdate "1" 0 +2
    Exec '"$INSTDIR\GameLoot.exe"'
SectionEnd

Section "Uninstall"
  !insertmacro CloseGameLoot
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "GameLoot"
  Delete "$DESKTOP\GameLoot.lnk"
  RMDir /r "$SMPROGRAMS\GameLoot"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\GameLoot"
  IfSilent done
  MessageBox MB_YESNO|MB_ICONQUESTION "هل تريد حذف بياناتك أيضًا؟$\r$\n(تسجيل الدخول في المتاجر والإعدادات وسجل البرنامج)" IDNO done
    RMDir /r "$LOCALAPPDATA\GameLootAr"
  done:
SectionEnd
