!include "${BUILD_RESOURCES_DIR}\shared.nsh"

; Upgrades are initiated only by an installed app after asset preservation.
; Do not let a manually downloaded update replace a full install without media.
!macro customInit
  ${IfNot} ${isUpdated}
    MessageBox MB_OK|MB_ICONINFORMATION "Open Settings in Kaleb3DWork and choose Check for updates. For a new PC, use the full Setup installer." /SD IDOK
    Abort
  ${EndIf}
  ${If} ${isForAllUsers}
    ReadRegStr $R7 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${IfNot} ${FileExists} "$R7\resources\all-users.flag"
    ${OrIfNot} ${FileExists} "${K3D_MEDIA}\picture-engine\photo.gguf"
      Abort
    ${EndIf}
  ${ElseIf} ${isForCurrentUser}
    ReadRegStr $R7 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R7 == ""
    ${OrIfNot} ${FileExists} "$R7\Kaleb3DWork.exe"
      Abort
    ${EndIf}
  ${Else}
    Abort
  ${EndIf}
!macroend

!macro customInstall
  ${If} $installMode == "all"
    !insertmacro markShared
  ${EndIf}
!macroend
