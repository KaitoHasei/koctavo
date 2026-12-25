!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  System::Call 'kernel32::SetEnvironmentVariable(t "KOCTAVO_FOLDER", t "$INSTDIR")'
  ${Do}
    ${If} $IsPowerShellAvailable == 0
      nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "if (@(Get-CimInstance -ClassName Win32_Process | ? {$$_.Path -and $$_.Path.StartsWith($$env:KOCTAVO_FOLDER, 'CurrentCultureIgnoreCase')}).Count -gt 0) { exit 0 } else { exit 3 }"`
      Pop $R0
      ${If} $R0 == 3
        ${ExitDo}
      ${EndIf}
      ${If} $R0 != 0
        StrCpy $IsPowerShellAvailable 1
      ${EndIf}
    ${EndIf}
    ${If} $IsPowerShellAvailable != 0
      !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0
      ${If} $R0 != 0
        ${ExitDo}
      ${EndIf}
    ${EndIf}
    ${If} $LANGUAGE == 1066
      StrCpy $R1 "${PRODUCT_NAME} đang mở. Hãy đóng ${PRODUCT_NAME} để ghi chú được lưu, rồi bấm Thử lại (Retry)."
    ${Else}
      StrCpy $R1 "${PRODUCT_NAME} is open. Close it so that your notes are saved, then click Retry."
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$R1" /SD IDCANCEL IDRETRY +3
    SetErrorLevel 2
    Quit
  ${Loop}
!macroend

!macro customInstall
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R0
  RMDir "$R0"
!macroend
