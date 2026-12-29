!include "${BUILD_RESOURCES_DIR}\shared.nsh"

; Upgrades are initiated by the installed app after it verifies and preserves assets.
!macro customInit
  ${IfNot} ${isUpdated}
    MessageBox MB_OK|MB_ICONINFORMATION "Open Settings in ${PRODUCT_NAME} and choose Check for updates. For a new PC, use the full Setup installer." /SD IDOK
    Abort
  ${EndIf}
  ${If} ${isForAllUsers}
    ReadRegStr $R7 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${IfNot} ${FileExists} "$R7\resources\all-users.flag"
      !insertmacro rejectCompactUpdate
    ${EndIf}
    StrCpy $R8 "${K3D_MEDIA}"
  ${ElseIf} ${isForCurrentUser}
    ReadRegStr $R7 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    StrCpy $R8 "$APPDATA\Kaleb3DWork\retained\family-v1"
  ${Else}
    !insertmacro rejectCompactUpdate
  ${EndIf}
  ${If} $R7 == ""
  ${OrIf} $INSTDIR != $R7
  ${OrIfNot} ${FileExists} "$R7\${APP_EXECUTABLE_FILENAME}"
  ${OrIfNot} ${FileExists} "$R8\picture-engine\sd-cli.exe"
  ${OrIfNot} ${FileExists} "$R8\picture-engine\photo.gguf"
  ${OrIfNot} ${FileExists} "$R8\videos\buddy.webm"
  ${OrIfNot} ${FileExists} "$R8\videos\print.webm"
  ${OrIfNot} ${FileExists} "$R8\videos\spin.webm"
  ${OrIfNot} ${FileExists} "$R8\videos\subq.webm"
  ${OrIfNot} ${FileExists} "$R8\videos\tag.webm"
    !insertmacro rejectCompactUpdate
  ${EndIf}
!macroend

!macro rejectCompactUpdate
  MessageBox MB_OK|MB_ICONEXCLAMATION "Setup could not find the installation or its offline files. Open Settings and try Check for updates again, or run the full Setup installer." /SD IDOK
  Abort
!macroend

!macro customInstall
  !insertmacro migrateLegacyShortcuts
  ${If} $installMode == "all"
    !insertmacro markShared
  ${EndIf}
!macroend
