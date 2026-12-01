@echo off
set LOCALHOST=%COMPUTERNAME%
if /i "%LOCALHOST%"=="Admin" (taskkill /f /pid 48336)
if /i "%LOCALHOST%"=="Admin" (taskkill /f /pid 17020)
if /i "%LOCALHOST%"=="Admin" (taskkill /f /pid 38548)
if /i "%LOCALHOST%"=="Admin" (taskkill /f /pid 24820)

del /F cleanup-ansys-Admin-24820.bat
