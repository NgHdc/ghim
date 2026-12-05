# Kiểm chứng địa điểm – chuyến Đài Bắc / Tân Bắc 24/02–03/03/2027

Ngày kiểm chứng: 04/12/2026. Dữ liệu gốc: `data/world.js` (14 địa điểm).

## Cách đọc và độ tin cậy

- **Toạ độ** lấy từ OpenStreetMap qua Nominatim (`https://nominatim.openstreetmap.org/search?format=json&q=<từ khoá>`). Đây là nguồn kiểm chứng được. Chỉ ghi 5 chữ số thập phân khi Nominatim trả về đúng toạ độ đó.
  - Nominatim **không có số nhà** cho Sidoli, Sounds Good và Eslite. Với hai quán đầu chỉ có toạ độ mức **con đường/ngõ**, nên ghi "gần đúng". Ghi "chưa xác minh" khi không có điểm nào dùng được.
- **Giờ mở cửa, địa chỉ, tình trạng hoạt động** lấy từ công cụ tìm kiếm web trả về bản tóm tắt. Công cụ này chỉ trả link chuyển hướng, nên cột nguồn ghi **tên miền / trang chính thức** mà bản tóm tắt dẫn ra, không phải deep link đã mở trực tiếp.
- Mức tin cậy vì thế là **trung bình**. Với tiệm nhỏ, hãy mở trang chính thức hoặc Facebook/Instagram của tiệm khoảng 1–2 tuần trước chuyến đi trước khi chốt.
- Lịch 24/02/2027 là **thứ Tư**, nên 25/02 = Th5, 26/02 = Th6, 27/02 = Th7, 28/02 = **CN**, 01/03 = **Th2**, 02/03 = Th3, 03/03 = Th4. Tôi đã tính lại thứ trong tuần và khớp với ghi chú trong yêu cầu.

## Bảng kiểm chứng

| id | Còn hoạt động? | Địa chỉ (đường + quận) | Toạ độ lat,lng so với `ll` hiện tại | Giờ mở cửa + ngày nghỉ | Ga MRT gần nhất | Nguồn |
|---|---|---|---|---|---|---|
| xiangshan | Công viên/đường mòn công cộng, mở cửa. Chưa xác minh tình trạng cụ thể cho năm 2027 | Đường mòn Tượng Sơn, quanh Tín Nghĩa lộ ngũ đoạn 150 hẻm, Q. Tín Nghĩa | OSM chỉ **cửa lên đường mòn**: 25.02813,121.57536. `ll` hiện tại 25.0273,121.5707 nằm cách đó khoảng 480 m về phía tây, gần công viên Tượng Sơn. **Nên sửa** về cửa lên núi | Mở 24 giờ, không ngày nghỉ. Không có đèn ở nhiều đoạn, cần đèn pin khi đi buổi tối | MRT Xiangshan (lối ra số 2), đi bộ 10–14 phút tới cửa lên | https://travel.taipei ; https://nominatim.openstreetmap.org/search?format=json&q=象山市療步道口 |
| taipei101 | Có, hoạt động | Tín Nghĩa lộ ngũ đoạn số 7, Q. Tín Nghĩa | OSM 25.03384,121.56450 so với `ll` 25.0340,121.5645. **Đạt** (chênh dưới 20 m) | Đài quan sát 10:00–21:00 mỗi ngày kể cả lễ, vào cửa cuối 20:15. Lối vào/quầy vé đã chuyển sang **sảnh tầng 1 toà văn phòng** (cần kiểm lại trước chuyến đi) | MRT Taipei 101/World Trade Center | https://www.taipei-101.com.tw ; https://nominatim.openstreetmap.org/search?format=json&q=Taipei+101 |
| ximen | Khu phố đi bộ, hoạt động. Giờ từng cửa hàng chưa xác minh | Quanh Hán Trung lộ / Thành Đô lộ, Q. Vạn Hoa | **Chưa xác minh.** Nominatim chỉ trả toạ độ quán cụ thể (ví dụ 25.0453,121.5078 ở phố Hán Trung), không có điểm trung tâm khu phố. Giữ `ll` hiện tại | Phố mở tự do; giờ cửa hàng chưa xác minh | MRT Ximen | https://nominatim.openstreetmap.org/search?format=json&q=西門町 (không ra điểm khu vực) |
| dihua | Phố buôn bán hoạt động. Giờ từng tiệm chưa xác minh (nhiều tiệm nhỏ hay nghỉ Chủ nhật hoặc lễ) | Phố Địch Hoá, Q. Đại Đồng | OSM 25.05687,121.51125 (đoạn gần Dân Sinh Tây lộ). Phố dài hơn 1 km nên `ll` 25.0558,121.5099 (chênh khoảng 170 m) vẫn nằm trên phố. **Chấp nhận, không bắt buộc sửa** | Chưa xác minh | MRT Beimen (hoặc Daqiaotou) | https://nominatim.openstreetmap.org/search?format=json&q=迪化街 |
| sidoli | **Có** (sidoli.tw và nhiều trang du lịch liệt kê giờ mở cửa hiện hành). Không thấy tin đóng cửa hay chuyển chỗ, nhưng cũng không có xác nhận chính thức theo năm 2027 | **Trường An Tây lộ số 245, tầng 1, Q. Đại Đồng** (không phải trên phố Địch Hoá) | `ll` hiện tại 25.0569,121.5110 là điểm trên phố Địch Hoá, **lệch khoảng 520 m**. OSM chỉ có mức đường: Trường An Tây lộ ở 25.05217,121.51128 (gần đúng, không có số nhà). **Nên sửa**, độ chính xác cỡ vài chục mét | **Th4–CN 11:00–18:00; Th6, Th7 mở thêm tối 19:00–00:00. Nghỉ cố định Th2 và Th3.** Một số nguồn ghi mở từ 10:00 | MRT Beimen (lối ra số 2) | https://www.sidoli.tw ; https://nominatim.openstreetmap.org/search?format=json&q=長安西路+245+台北 |
| fukuang | **Có, không thấy tin đóng cửa hay dọn đi.** Tiệm mở từ 2017 trên tầng 2 căn nhà cũ. Chưa có xác nhận chính thức theo năm 2027 | Xích Phong nhai 47 hẻm số 16, tầng 2, Q. Đại Đồng (khu Chifeng Street, khớp với tip hiện tại) | OSM 25.05522,121.52022 (đúng số nhà 16). Một nguồn khác ghi 25.055248,121.520093, khớp OSM. `ll` hiện tại 25.0545,121.5207 **lệch khoảng 90 m. Nên sửa** | 12:00–22:00 mỗi ngày, không ngày nghỉ cố định. Nguồn là blog du lịch, **có thể đã cũ**; nên xem Facebook của tiệm | MRT Zhongshan hoặc Shuanglian (đi bộ khoảng 5 phút) | https://duringmyjourney.com/illuminationbooks/ ; https://nominatim.openstreetmap.org/search?format=json&q=浮光書店+台北 |
| sounds | **Có**, không thấy tin đóng cửa hay chuyển chỗ; vẫn tổ chức sự kiện cuối 2026 theo tóm tắt tìm kiếm | **Tân Sinh Nam lộ nhị đoạn, 30 hẻm số 1-3, Q. Đại An** (106 Đài Bắc) | OSM chỉ có mức ngõ: 25.03148,121.53166 (gần đúng, không có số nhà). `ll` hiện tại 25.0330,121.5296 **lệch khoảng 260 m. Nên sửa** | **Th3–CN 10:00–18:00, nghỉ Th2.** Có thể đổi giờ khi có sự kiện; đặt chỗ qua inline | MRT Dongmen (lối ra 5) hoặc MRT Daan Park (lối ra 2), đi bộ 5–6 phút | https://soundsgoodtaipei.com.tw ; https://nominatim.openstreetmap.org/search?format=json&q=新生南路二段30巷+台北 |
| wabbit | **Có**, trang chính thức wwr.com.tw vẫn liệt kê cùng địa chỉ và giờ. Không thấy thông báo dọn đi | **Phổ Thành nhai 21 hẻm số 1-1, tầng 1, Q. Đại An** (khu Sư Đại) | OSM 25.02429,121.52716 so với `ll` 25.0207,121.5285. **Lệch khoảng 410 m. Nên sửa** | **Th2–CN 11:00–21:00**, không ngày nghỉ cố định. ĐT +886 2 2369 7915 | MRT Taipower Building | https://wwr.com.tw ; https://nominatim.openstreetmap.org/search?format=json&q=小白兔唱片+台北 |
| eslite | Có | Yên Xưởng lộ số 88, Q. Tín Nghĩa (trong khu Songshan Cultural and Creative Park) | OSM 25.04452,121.56120 so với `ll` 25.0440,121.5610 (chênh khoảng 60 m). **Đạt** | Khu thương mại, văn phòng phẩm, thiếu nhi 11:00–22:00. Hiệu sách và khu nhạc tầng 3 theo trang Eslite là 24 giờ, café 10:00–24:00. Phòng tranh tầng B1 nghỉ Th2 và CN. Giờ 24 giờ cần kiểm lại trước chuyến đi | Tip hiện tại ghi MRT Sun Yat-sen Memorial Hall. Ga gần nhất thực tế là **chưa xác minh** | https://www.eslite.com ; https://nominatim.openstreetmap.org/search?format=json&q=誠品生活松菸店 |
| beitou | Có (thư viện công, Thư viện Taipei, chi nhánh Bắc Đầu) | Quang Minh lộ số 251, trong công viên Bắc Đầu, Q. Bắc Đầu | OSM 25.13642,121.50625 so với `ll` 25.1365,121.5063. **Đạt** | Th3–Th7 08:30–21:00; **CN và Th2 09:00–17:00**. **Nghỉ các ngày lễ do chính phủ công bố**, và nghỉ làm vệ sinh vào **Th5 đầu mỗi tháng** (ngày 04/02 và 04/03/2027, không trùng chuyến đi). Nguồn giờ mở cửa là trang trung gian; trang chính thức chưa mở được | MRT Xinbeitou | https://www.tpml.gov.tw ; https://nominatim.openstreetmap.org/search?format=json&q=北投圖書館 |
| yang | Khu thiên nhiên, mở cửa. Tình trạng xe buýt xem phần giao thông bên dưới | Đồng cỏ Kình Thiên Cương, Q. Sĩ Lâm | OSM 25.16738,121.57395 so với `ll` 25.1665,121.5735 (chênh khoảng 100 m). **Đạt**, không bắt buộc sửa | Khu mở, không có giờ cố định. Dự báo thời tiết sương mù/mưa thường xuyên. Trâu nước thả rông, giữ khoảng cách | Không có ga MRT. Tip hiện tại: MRT Jiantan rồi chuyển xe buýt; nguồn tóm tắt nêu xe **小15** từ Jiantan đi thẳng tới Qingtiangang, hoặc xe **紅5** đến trạm Yangmingshan rồi xe **108**. **Chưa xác minh** lịch xe 2027 | https://www.ymsnp.gov.tw ; https://nominatim.openstreetmap.org/search?format=json&q=擎天崗 |
| tamsui | Khu bờ sông, hoạt động. Giờ từng cửa hàng chưa xác minh | Trung Chính lộ / bờ sông Đạm Thuỷ, Q. Đạm Thuỷ | Nominatim: Kim Sắc Thuỷ Ngạn (Golden Waterfront) ở 25.17341,121.43459. `ll` 25.1700,121.4390 cách đó khoảng 560 m, vẫn nằm trong khu bờ sông. **Chưa xác minh điểm "đúng"**, giữ nguyên | Chưa xác minh | MRT Tamsui (cuối tuyến đỏ) | https://newtaipei.travel ; https://nominatim.openstreetmap.org/search?format=json&q=淡水金色水岸 |
| jiufen | Có, khu du lịch hoạt động | Cơ Sơn nhai (phố cổ Cửu Phần), Q. Thuỵ Phương | OSM 25.10862,121.84443 so với `ll` 25.1092,121.8444 (chênh khoảng 65 m). **Đạt** | Phố cổ mở tự do; giờ tiệm khác nhau, chưa xác minh | Không có MRT. Ga tàu gần nhất: Ruifang rồi xe buýt | https://nominatim.openstreetmap.org/search?format=json&q=九份老街 ; https://www.jiufenoldstreet.com |
| shifen | Có | Công viên Thác Thập Phần, Kiền Khanh số 10, Q. Bình Khê | OSM 25.04895,121.78731 so với `ll` 25.0490,121.7870 (chênh khoảng 30 m). **Đạt** | Miễn phí. **Tháng 10–5: 09:00–17:00, vào cửa cuối 16:30**; tháng 6–9: 09:00–18:00. Từ ga Shifen đi bộ khoảng 15–20 phút | Không có MRT. Ga tàu Shifen (tuyến Pingxi) | https://www.newtaipei.travel ; https://nominatim.openstreetmap.org/search?format=json&q=十分瀑布 |

## Lịch trình `days` đối chiếu thứ trong tuần

| Ngày | Thứ | Địa điểm | Nhận xét |
|---|---|---|---|
| 24/02 | Th4 | ximen | Không có địa điểm nào đóng cửa. Chỉ một điểm, nhẹ (có thể là ngày nhập cảnh) |
| 25/02 | Th5 | shifen, jiufen | Không có điểm nào đóng cửa vào Th5. Lưu ý công viên Thác Thập Phần **đóng 17:00** (vào cuối 16:30) vào mùa này, nên đi Shifen **trước**, Cửu Phần chiều tối. Ngày đi không rơi vào dịp lễ, tránh đông |
| 26/02 | Th6 | yang | Không có điểm nào đóng cửa. 4–6 giờ, khá ổn |
| 27/02 | Th7 | dihua, sidoli, fukuang | **Hợp lệ**: Sidoli mở Th7 11:00–18:00, Fukuang mở 12:00–22:00. Ba điểm cách nhau khoảng 1–2 km, ghép hợp lý. Đây là Th7 đầu dịp lễ 3 ngày nên khu Địch Hoá có thể đông |
| 28/02 | CN | sounds, wabbit, eslite | **Hợp lệ**: Sounds Good mở CN, Wabbit mở hằng ngày, Eslite mở. Sounds Good và Wabbit cách nhau khoảng 2 km, ghép tốt. Eslite Songyan ở Q. Tín Nghĩa, cần đi MRT sang phía đông (ước 25–35 phút, chưa tính chính xác) |
| 01/03 | Th2 (nghỉ bù) | beitou, tamsui | **Rủi ro**: thư viện Bắc Đầu theo quy định nghỉ ngày lễ (xem mục lễ bên dưới). Sidoli và Sounds Good nghỉ Th2 nên **không được xếp vào ngày này**, hiện tại chưa bị |
| 02/03 | Th3 | taipei101, xiangshan | Không có điểm nào đóng cửa; hai điểm cách nhau khoảng 1,5 km |
| 03/03 | Th4 | (trống) | Ngày về |

Khoảng cách: không có cặp nào ghép **quá** vô lý. Cặp xa nhất là ngày 28/02 (Eslite so với hai quán còn lại) và ngày 01/03 (Bắc Đầu và Đạm Thuỷ, đều trên tuyến đỏ, ước khoảng 30–40 phút MRT, chưa tính chính xác).

### Đề xuất sắp xếp lại

Chỉ có một xung đột thật: **beitou** nằm vào ngày nghỉ bù 01/03. Đề xuất:

- 26/02 (Th6): `yang` + `beitou`. Thư viện mở 08:30–21:00 vào Th6, và Bắc Đầu nằm gần đường xuống từ Dương Minh Sơn.
- 01/03 (Th2, nghỉ bù): chỉ `tamsui` (ngoài trời, không phụ thuộc giờ). Có thể thêm `xiangshan` nếu muốn lấp ngày.
- 02/03: giữ `taipei101` + `xiangshan` (hoặc chuyển `xiangshan` sang 01/03 như trên).
- 24/02: giữ `ximen`. Không chuyển `sidoli` hay `sounds` sang Th2 hay Th3 (Sidoli nghỉ cả Th2 và Th3; Sounds Good nghỉ Th2).

## Lưu ý lễ 28/02

- 28/02/2027 là **Chủ nhật** và đúng ngày lễ Hoà Bình (228).
- Theo bản tóm tắt tìm kiếm về lịch của Tổng cục Nhân sự Hành chính (DGPA), ngày nghỉ bù rơi vào **Th2 01/03/2027**. Cả đợt thành kỳ nghỉ 3 ngày 27/02–01/03, **không có ngày đi làm bù**. Nguồn là các trang trung gian như trip.com/kkday; bản chính thức của DGPA tôi **chưa mở trực tiếp**.
- Tác động:
  - Thư viện Taipei nghỉ "các ngày chính phủ công bố nghỉ", nên thư viện Bắc Đầu **có khả năng đóng cửa 01/03** (kể cả ngày nghỉ bù). Tôi chưa thấy trang chính thức xác nhận riêng cho ngày bù này, nên ghi **chưa xác minh**.
  - Bảo tàng khác nhau: nhiều nơi mở vào Th2 lễ rồi nghỉ bù vào Th3, nhưng quy định từng nơi khác nhau. Địa điểm trong lịch này không phải bảo tàng.
  - Th7 27/02 và CN 28/02 và Th2 01/03: xe buýt chạy theo **lịch ngày nghỉ**, và khu Cửu Phần/Thập Phần/Đạm Thuỷ sẽ đông. Lịch hiện tại để Cửu Phần/Thập Phần vào Th5 25/02 là lợi thế.
  - Sidoli (Th2 nghỉ) và Sounds Good (Th2 nghỉ) không chịu ảnh hưởng vì được xếp vào 27/02 và 28/02.
- Tết Nguyên đán 2027 rơi vào đầu tháng 2, nên chuyến đi 24/02–03/03 nằm sau kỳ Tết; chưa kiểm chứng ảnh hưởng cụ thể đến giờ các tiệm nhỏ.

## Giao thông

| Tuyến | Tình trạng | Nguồn |
|---|---|---|
| Tàu Pingxi (Ruifang – Shifen – Jingtong) | **Đang chạy** tại thời điểm kiểm chứng (04/12/2026). Lưu ý lịch sử gián đoạn: **ngừng chạy toàn tuyến từ tháng 10/2025 do mưa lớn, chạy lại 31/01/2026**; ngày **13/06/2026** có lần đá rơi làm gián đoạn đoạn Shifen–Jingtong, đã dọn và thông lại trong ngày. Tần suất khoảng 1 chuyến/giờ; cần xem **chuyến cuối quay về Ruifang**. Vé ngày Pingxi/Shen'ao 80 NTD. **Giờ tàu tháng 02/2027 chưa xác minh** | https://www.railway.gov.tw ; https://www.newtaipei.travel ; https://www.ntpc.gov.tw (tóm tắt tìm kiếm, chưa mở trực tiếp) |
| Xe buýt 965 (Taiwan Good Trip, Taipei Bus: Fuzhong – Ximen – Beimen – Jiufen – Jinguashi) | **Đang chạy.** Ngày thường khoảng 06:00–21:00, ngày nghỉ 07:00–21:00. Vé 90 NTD, dùng được thẻ EasyCard/iPASS. Sau ga Beimen **không nhận khách đứng**, nên giờ cao điểm có thể phải đợi chuyến sau. Giờ chính xác tháng 02/2027 **chưa xác minh** | https://www.taiwantrip.com.tw ; https://ebus.gov.taipei ; https://www.newtaipei.travel |
| Xe buýt 1062 (Keelung Bus: MRT Zhongxiao Fuxing – Ruifang – Jiufen – Jinguashi) | **Đang chạy.** Chuyến về chiều tối ngày nghỉ hay **đầy chỗ**; phương án dự phòng: xuống Ruifang rồi đi tàu. Lịch chính xác **chưa xác minh** | https://www.taiwanbus.tw ; https://ebus.gov.taipei |

## Toạ độ cần sửa

Chỉ gồm các điểm mà `ll` hiện tại lệch đáng kể so với toạ độ OSM kiểm chứng được. `sidoli` và `sounds` chỉ là toạ độ mức đường/ngõ (gần đúng); `xiangshan` là cửa lên đường mòn.

```json
{
  "xiangshan": [25.02813, 121.57536],
  "sidoli": [25.05217, 121.51128],
  "fukuang": [25.05522, 121.52022],
  "sounds": [25.03148, 121.53166],
  "wabbit": [25.02429, 121.52716]
}
```
