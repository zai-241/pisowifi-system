@echo off
color 0A
echo =======================================================
echo          SANI-ZS PISOWIFI - ESP32 Flasher Tool
echo =======================================================
echo.
echo This tool requires arduino-cli to be installed.
echo If not installed, you can flash 'esp32-coin-slot.ino' 
echo manually using the standard Arduino IDE.
echo.

:: Detect if arduino-cli is installed
where arduino-cli >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] arduino-cli is not found in your system PATH!
    echo Please install arduino-cli or use the Arduino IDE.
    echo.
    pause
    exit /b
)

if not exist "%~dp0config.h" (
    echo [ERROR] Copy config.example.h to config.h and fill it in first.
    pause
    exit /b
)

echo [1/2] Compiling the firmware for ESP32...
arduino-cli compile --fqbn esp32:esp32:esp32 "%~dp0."
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Compilation failed. Please check your code.
    pause
    exit /b
)

echo [SUCCESS] Compilation successful!
echo.

:: Ask for COM port
set /p com_port="Enter your ESP32 COM port (e.g., COM3, COM4): "

echo.
echo [2/2] Uploading firmware to %com_port%...
arduino-cli upload -p %com_port% --fqbn esp32:esp32:esp32 "%~dp0."
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Upload failed. Make sure the ESP32 is plugged into %com_port% and the BOOT button is held if necessary.
    pause
    exit /b
)

echo.
echo =======================================================
echo [SUCCESS] Firmware flashed perfectly! The ESP32 is ready.
echo =======================================================
pause
