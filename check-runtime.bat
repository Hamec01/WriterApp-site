@echo off
REM Check and install Visual C++ Redistributables needed for WriterApp

echo.
echo ========================================
echo WriterApp Runtime Dependencies Checker
echo ========================================
echo.

REM Check for Visual C++ 2013 Runtime (msvcr120.dll)
echo Checking for Visual C++ 2013 Runtime...
reg query "HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{F0C3F5D1-1ADE-321E-8167-68EF0DE699A5}" >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Visual C++ 2013 Runtime (x64) is installed
) else (
    echo [MISSING] Visual C++ 2013 Runtime (x64)
    echo Installing... this may take a minute
    powershell -Command "Start-Process 'https://support.microsoft.com/en-us/help/2977003' -Wait"
)

REM Check for Visual C++ 2015-2022 Runtime
echo.
echo Checking for Visual C++ 2015-2022 Runtime...
reg query "HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{E2803110-78B3-3D79-D029-1B33BF821F60}" >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Visual C++ 2015-2022 Runtime (x64) is installed
) else (
    echo [MISSING] Visual C++ 2015-2022 Runtime
    echo.
    echo Please download and install from:
    echo https://support.microsoft.com/en-us/help/2977003
    echo.
    pause
)

echo.
echo ========================================
echo If all runtimes are installed, WriterApp should now work.
echo Try running WriterApp.exe again.
echo ========================================
echo.
pause
