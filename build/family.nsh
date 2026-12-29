!include "${BUILD_RESOURCES_DIR}\shared.nsh"

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW showFullSetupProgress
  Function showFullSetupProgress
    !insertmacro MUI_HEADER_TEXT "Installing ${PRODUCT_NAME}" "Offline picture files and lessons can take several minutes to unpack. Please leave setup open."
  FunctionEnd
!macroend

!macro customInstall
  !insertmacro migrateLegacyShortcuts
  ${If} $installMode == "all"
    ; Keep the shared model and lessons across small application-only upgrades.
    CreateDirectory "${K3D_MEDIA}\videos"
    SetOutPath "${K3D_MEDIA}\videos"
    File "${PROJECT_DIR}\public\assets\buddy.webm"
    File "${PROJECT_DIR}\public\assets\print.webm"
    File "${PROJECT_DIR}\public\assets\spin.webm"
    File "${PROJECT_DIR}\public\assets\subq.webm"
    File "${PROJECT_DIR}\public\assets\tag.webm"
    SetOutPath "$INSTDIR"
    ClearErrors
    Rename "$INSTDIR\resources\picture-engine" "${K3D_MEDIA}\picture-engine"
    ${If} ${Errors}
      ; Reinstallation or a user-selected install drive on another volume.
      ClearErrors
      CreateDirectory "${K3D_MEDIA}\picture-engine"
      CopyFiles /SILENT "$INSTDIR\resources\picture-engine\*.*" "${K3D_MEDIA}\picture-engine"
      ${If} ${Errors}
        MessageBox MB_ICONEXCLAMATION|MB_OK "The shared picture library could not be saved. Check free space and run the full installer again." /SD IDOK
      ${Else}
        RMDir /r "$INSTDIR\resources\picture-engine"
      ${EndIf}
    ${EndIf}
    !insertmacro markShared
  ${EndIf}
!macroend
