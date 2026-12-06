@echo off
cd /d "%~dp0"
npm run agent-poller
if errorlevel 1 pause
