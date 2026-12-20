!ifdef BUILD_UNINSTALLER
  !include MUI2.nsh
  !include nsDialogs.nsh

  Var SwitchboardDeleteData
  Var SwitchboardDeleteDataCheckbox

  !macro customUnWelcomePage
    !insertmacro MUI_UNPAGE_WELCOME
    UninstPage custom un.SwitchboardDataPage un.SwitchboardDataPageLeave
  !macroend

  !macro customUnInstall
    ${ifnot} ${isUpdated}
      ${if} $SwitchboardDeleteData == "1"
        ; Restore startup entries before the
        ; AppData backup that holds their original state is deleted.
        DetailPrint "Restoring startup entries..."
        ClearErrors
        StrCpy $0 1
        ExecShellWait "runas" "$INSTDIR\Switchboard.exe" "--switchboard-restore-startup" SW_HIDE $0
        ${If} ${Errors}
        ${OrIf} $0 != 0
          Abort "Cleanup failed or was cancelled. Switchboard data and startup backups were kept. Retry or uninstall without deleting personal data."
        ${EndIf}

        DetailPrint "Removing Switchboard settings, history, caches and managed RAMMap..."
        RMDir /r "$APPDATA\Switchboard"
        RMDir /r "$APPDATA\RamUtil"
        RMDir /r "$LOCALAPPDATA\Switchboard"
        RMDir /r "$LOCALAPPDATA\RamUtil"
        RMDir /r "$TEMP\Switchboard"
        RMDir /r "$TEMP\RamUtil"
      ${else}
        DetailPrint "Keeping Switchboard settings and caches for a future reinstall."
      ${endif}
    ${endif}
  !macroend

  Function un.SwitchboardDataPage
    !insertmacro MUI_HEADER_TEXT "Remove personal data?" "Choose whether to delete Switchboard data."

    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateCheckbox} 0 20u 100% 12u "Delete all Switchboard data and settings"
    Pop $SwitchboardDeleteDataCheckbox
    ${If} $SwitchboardDeleteData == "1"
      ${NSD_Check} $SwitchboardDeleteDataCheckbox
    ${Else}
      ${NSD_Uncheck} $SwitchboardDeleteDataCheckbox
    ${EndIf}

    ${NSD_CreateLabel} 0 42u 100% 52u "This removes $APPDATA\Switchboard (settings, history, Chromium caches, managed RAMMap). Windows may ask for administrator approval."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function un.SwitchboardDataPageLeave
    ${NSD_GetState} $SwitchboardDeleteDataCheckbox $SwitchboardDeleteData
  FunctionEnd
!endif

!ifndef BUILD_UNINSTALLER
  !macro customHeader
    Function .onInstSuccess
      ${if} ${isUpdated}
        ; The installer is still locked until NSIS exits. Cleanup runs independently.
        ExecShell "open" "$INSTDIR\resources\Switchboard.Windows.exe" 'cleanup-update "$EXEPATH" "${VERSION}"' SW_HIDE
      ${endif}
    FunctionEnd
  !macroend
!endif
