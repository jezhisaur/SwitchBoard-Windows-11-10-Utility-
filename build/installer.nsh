!macro loadGuard
  InitPluginsDir
  File "/oname=$PLUGINSDIR\InstallGuard.exe" "${BUILD_RESOURCES_DIR}\generated\InstallGuard.exe"
!macroend

!macro guardResult
  Pop $R8
  ${If} $R8 S!= "0"
    MessageBox MB_ICONSTOP|MB_OK "Switchboard stopped to protect your files. Close the app, check for linked folders, and keep unrelated files outside the installation folder. For a new install, choose an empty folder." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend

!ifdef BUILD_UNINSTALLER
  !include MUI2.nsh
  !include nsDialogs.nsh

  Var SwitchboardDeleteData
  Var SwitchboardDeleteDataCheckbox

  !macro customUnWelcomePage
    !insertmacro MUI_UNPAGE_WELCOME
    UninstPage custom un.SwitchboardDataPage un.SwitchboardDataPageLeave
  !macroend

  !macro customUnInit
    ${If} ${isDeleteAppData}
      ; The generic builder flag skips startup restoration and the consent page.
      SetErrorLevel 1
      Abort
    ${EndIf}
  !macroend

  !macro customUnInstall
    !insertmacro loadGuard
    nsExec::Exec '"$PLUGINSDIR\InstallGuard.exe" check "$INSTDIR"'
    !insertmacro guardResult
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
        SetShellVarContext current
        nsExec::Exec '"$PLUGINSDIR\InstallGuard.exe" profile'
        !insertmacro guardResult
        ${If} $installMode == "all"
          SetShellVarContext all
        ${EndIf}
      ${else}
        DetailPrint "Keeping Switchboard settings and caches for a future reinstall."
      ${endif}
    ${endif}
  !macroend

  !macro customRemoveFiles
    SetOutPath "$TEMP"
    nsExec::Exec '"$PLUGINSDIR\InstallGuard.exe" remove "$INSTDIR"'
    !insertmacro guardResult
    RMDir "$INSTDIR"
    ClearErrors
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
  !macro checkPriorInstall ROOT
    ReadRegStr $R6 ${ROOT} "${UNINSTALL_REGISTRY_KEY}" UninstallString
    ${If} $R6 != ""
      ReadRegStr $R7 ${ROOT} "${INSTALL_REGISTRY_KEY}" InstallLocation
      nsExec::Exec '"$PLUGINSDIR\InstallGuard.exe" upgrade "$R7"'
      !insertmacro guardResult
    ${EndIf}
  !macroend

  !macro customHeader
    Section "-Check destination"
      !insertmacro loadGuard
      ReadRegStr $R7 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
      nsExec::Exec '"$PLUGINSDIR\InstallGuard.exe" target "$INSTDIR" "$R7"'
      !insertmacro guardResult
      !insertmacro checkPriorInstall SHELL_CONTEXT
      ${If} $installMode == "all"
        !insertmacro checkPriorInstall HKCU
      ${EndIf}
    SectionEnd
    Function .onInstSuccess
      ${if} ${isUpdated}
        ; The installer is still locked until NSIS exits. Cleanup runs independently.
        ExecShell "open" "$INSTDIR\resources\Switchboard.Windows.exe" 'cleanup-update "$EXEPATH" "${VERSION}"' SW_HIDE
      ${endif}
    FunctionEnd
  !macroend
!endif
