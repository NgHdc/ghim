@echo off
rem Mo ghim. day du tinh nang (tim gia ve truc tiep) tren may nay.
cd /d "%~dp0"
set PORT=5173
rem Tu cap nhat Traveloka/Vietjet qua trinh duyet: 0 = tat (mac dinh), 1 = bat (ton token)
if not defined TRAVELOKA_AGENT set TRAVELOKA_AGENT=0
start "" http://localhost:5173/#ve-may-bay
echo ghim. dang chay tai http://localhost:5173  -  dong cua so nay de tat.
node server.mjs
