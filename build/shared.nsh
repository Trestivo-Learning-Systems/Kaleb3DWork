; Only Windows setup writes the machine-wide offline library. User projects,
; spool settings and encrypted keys never enter this directory.
!define K3D_MEDIA "$PROGRAMFILES64\Trestivo\Kaleb3DWork Assets\family-v1"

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
