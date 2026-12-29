; Only Windows setup writes the machine-wide offline library. User projects,
; spool settings and encrypted keys never enter this directory.
!define K3D_MEDIA "$PROGRAMFILES64\Trestivo\Kaleb3DWork Assets\family-v1"

!macro finishShortcutRename legacy updated
  ${If} ${FileExists} "${legacy}"
    ${IfNot} ${FileExists} "${updated}"
      CreateShortCut "${updated}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ${If} ${FileExists} "${updated}"
        WinShell::SetLnkAUMI "${updated}" "${APP_ID}"
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "${updated}"
      WinShell::UninstShortcut "${legacy}"
      Delete "${legacy}"
    ${EndIf}
  ${EndIf}
!macroend

!macro migrateLegacyShortcuts
  ; The template normally renames these links using the old registry value.
  ; Recover if that value was missing or if the rename collided with a new link.
  !insertmacro finishShortcutRename "$SMPROGRAMS\Kaleb3DWork.lnk" "$newStartMenuLink"
  ${IfNot} ${isNoDesktopShortcut}
    !insertmacro finishShortcutRename "$DESKTOP\Kaleb3DWork.lnk" "$newDesktopLink"
  ${EndIf}
!macroend

!macro markShared
  FileOpen $R6 "$INSTDIR\resources\all-users.flag" w
  FileWrite $R6 "family-v1"
  FileClose $R6
!macroend

!macro customUnInstall
  ${If} $installMode == "all"
  ${AndIfNot} ${isUpdated}
    ${If} ${FileExists} "$INSTDIR\resources\all-users.flag"
      RMDir /r "${K3D_MEDIA}\picture-engine"
      RMDir /r "${K3D_MEDIA}\videos"
      RMDir "${K3D_MEDIA}"
      RMDir "$PROGRAMFILES64\Trestivo\Kaleb3DWork Assets"
    ${EndIf}
  ${EndIf}
!macroend
