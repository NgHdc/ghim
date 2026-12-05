@echo off
rem Mo ghim. day du tinh nang (tim gia ve truc tiep) tren may nay.
cd /d "%~dp0"
set PORT=5173
rem Tu cap nhat Traveloka/Vietjet qua trinh duyet: 0 = tat, 1 = bat (mac dinh)
if not defined TRAVELOKA_AGENT set TRAVELOKA_AGENT=1
if not defined BROWSER_AGENT set BROWSER_AGENT=agy
start "" http://localhost:5173/#ve-may-bay
echo ghim. dang chay tai http://localhost:5173  -  dong cua so nay de tat.
node server.mjs
