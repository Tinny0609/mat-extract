@echo off
REM mat-extract startup script (ASCII-safe for Windows batch compatibility)
setlocal

echo ========================================
echo   mat-extract Material Standard Data Extraction System
echo ========================================
echo.

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not installed. Please install from https://nodejs.org/
    pause
    exit /b 1
)

set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%" neq "\" set "SCRIPT_DIR=%SCRIPT_DIR%\"

echo Working directory: %SCRIPT_DIR%
echo.

echo [1/2] Starting backend service (port 3001)...
start "mat-extract-server" /D "%SCRIPT_DIR%server" cmd /k "npm run dev"

timeout /t 5 /nobreak >nul

echo [2/2] Starting frontend service (port 5174)...
start "mat-extract-client" /D "%SCRIPT_DIR%client" cmd /k "npm run dev"

echo.
echo ========================================
echo   Startup complete!
echo   Frontend: http://localhost:5175
echo   Backend:  http://localhost:3001
echo ========================================
echo.
echo Tip: Close the corresponding window to stop the service.

endlocal
pause
