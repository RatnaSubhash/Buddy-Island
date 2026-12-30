; The setup file for Buddy Island. Build it with: node installer/build.mjs
; It installs for the current user only, so Windows never asks for an administrator.
Unicode true
SetCompressor /SOLID lzma
ManifestDPIAware true
RequestExecutionLevel user
!include MUI2.nsh
!include LogicLib.nsh
!include WinVer.nsh
!include x64.nsh

; The test build has its own name and folders, so it can never touch the real Buddy.
!ifdef TEST
  !define NAME "Buddy Island Test"
  !define FOLDER "BuddyIslandTest"
  !define PAGES "$LOCALAPPDATA\BuddyIslandTest-pages"
!else
  !define NAME "Buddy Island"
  !define FOLDER "BuddyIsland"
  !define PAGES "$LOCALAPPDATA\app.buddyisland.desktop"
!endif
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${FOLDER}"
!define WEBVIEW "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\${FOLDER}"
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey LegalCopyright "MIT licence"

!define MUI_ICON "..\app\icons\icon.ico"
!define MUI_UNICON "..\app\icons\icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_WELCOMEPAGE_TITLE "${NAME}"
!define MUI_WELCOMEPAGE_TEXT "A small island at the top of your screen.$\r$\n$\r$\nIt is free, with no account and no ads. It installs only for you and needs no administrator.$\r$\n$\r$\nIf Buddy is already installed, it is updated and your settings stay. If Buddy is open, it closes and comes back by itself."
!define MUI_ABORTWARNING
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow

!define MUI_PAGE_CUSTOMFUNCTION_SHOW installButton
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Puts the new file in place. The old one steps aside and comes back if that fails. A virus scanner may hold a file for a moment.
!macro Swap FILE
  StrCpy $1 0
  ${Do}
    ClearErrors
    ${If} ${FileExists} "$INSTDIR\${FILE}.exe"
      Rename "$INSTDIR\${FILE}.exe" "$INSTDIR\${FILE}.old.exe"
    ${EndIf}
    ${IfNot} ${Errors}
      Rename "$INSTDIR\${FILE}.new.exe" "$INSTDIR\${FILE}.exe"
      ${IfNot} ${Errors}
        ${Break}
      ${EndIf}
      Rename "$INSTDIR\${FILE}.old.exe" "$INSTDIR\${FILE}.exe"
    ${EndIf}
    Sleep 500
    IntOp $1 $1 + 1
  ${LoopUntil} $1 > 20
  ${If} $1 > 20
    Goto failed
  ${EndIf}
!macroend

!ifdef TEST
!macro OnlyInTests
  ReadEnvStr $0 "BUDDY_HOME"
  ReadEnvStr $1 "BUDDY_DATA"
  ${If} $0 == ""
  ${OrIf} $1 == ""
    MessageBox MB_OK "This is the test setup. tests/installer.mjs runs it." /SD IDOK
    SetErrorLevel 3
    Quit
  ${EndIf}
!macroend
Function un.onInit
  !insertmacro OnlyInTests
FunctionEnd
!endif

Function installButton
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:Install"
FunctionEnd

Function .onInit
!ifdef TEST
  !insertmacro OnlyInTests
!endif
  ${IfNot} ${AtLeastBuild} 22000
    MessageBox MB_OK|MB_ICONINFORMATION "Buddy Island needs Windows 11." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\${WEBVIEW}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\${WEBVIEW}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONINFORMATION "Buddy Island needs Microsoft's free WebView2, which this PC doesn't have.$\r$\n$\r$\nOpen Microsoft's download page? Run this setup again afterwards." /SD IDNO IDNO +2
    ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/"
    SetErrorLevel 2
    Quit
  ${EndIf}
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  ; The new files go next to the old ones first, so a failed update leaves the old Buddy working.
  ClearErrors
  File "/oname=buddy-island.new.exe" "${BUILD}\buddy-island.exe"
  File "/oname=buddy-hook.new.exe" "${BUILD}\buddy-hook.exe"
  ${If} ${Errors}
    Goto failed
  ${EndIf}
  ExecWait '"$INSTDIR\buddy-island.new.exe" --close "$INSTDIR"' $0

  Delete "$INSTDIR\buddy-island.old.exe"
  Delete "$INSTDIR\buddy-hook.old.exe"
  !insertmacro Swap "buddy-hook"
  !insertmacro Swap "buddy-island"
  Delete "$INSTDIR\buddy-island.old.exe"
  Delete "$INSTDIR\buddy-hook.old.exe"

  File "/oname=LICENSE.txt" "..\LICENSE"
  File "/oname=FONT-LICENSE.txt" "..\ui\onest-license.txt"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\buddy-island.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\buddy-island.exe"
  WriteRegStr HKCU "${KEY}" "Publisher" "Buddy Island"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ; A silent setup only starts Buddy again if it was open before.
  ${IfNot} ${Silent}
  ${OrIf} $0 == 10
    Exec '"$INSTDIR\buddy-island.exe"'
  ${EndIf}
  Goto done

  failed:
  Delete "$INSTDIR\buddy-island.new.exe"
  Delete "$INSTDIR\buddy-hook.new.exe"
  ; The old pair stays together.
  ${If} ${FileExists} "$INSTDIR\buddy-hook.old.exe"
    Delete "$INSTDIR\buddy-hook.exe"
    Rename "$INSTDIR\buddy-hook.old.exe" "$INSTDIR\buddy-hook.exe"
  ${EndIf}
  ${If} $0 == 10
    Exec '"$INSTDIR\buddy-island.exe"'
  ${EndIf}
  MessageBox MB_OK|MB_ICONEXCLAMATION "Buddy's files are in use, so they couldn't be replaced.$\r$\n$\r$\nRestart the PC and run this setup again. Your settings are safe." /SD IDOK
  SetErrorLevel 1
  Quit
  done:
SectionEnd

Section Uninstall
  ; Closes Buddy, takes it out of the agents' settings and stops it starting with Windows.
  ExecWait '"$INSTDIR\buddy-island.exe" --leave' $0
  ${If} $0 <> 0
    MessageBox MB_OK|MB_ICONINFORMATION "Buddy couldn't take itself out of an agent's settings. If Claude Code, Codex or Antigravity mentions buddy-hook later, remove that entry in its settings." /SD IDOK
  ${EndIf}
  Delete "$INSTDIR\buddy-island.exe"
  Delete "$INSTDIR\buddy-hook.exe"
  Delete "$INSTDIR\buddy-island.old.exe"
  Delete "$INSTDIR\buddy-hook.old.exe"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\FONT-LICENSE.txt"
  Delete "$INSTDIR\uninstall.exe"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  DeleteRegKey HKCU "${KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your notes, tasks, settings and downloaded voices?$\r$\n$\r$\nChoose No to keep them for a later install." /SD IDNO IDNO keep
  RMDir /r "$LOCALAPPDATA\${FOLDER}\data"
  RMDir /r "${PAGES}"
  keep:
  ; Only goes when it is empty.
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
SectionEnd
