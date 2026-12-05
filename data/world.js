// Dữ liệu chuyến đi. Cấu trúc: quốc gia → thành phố/vùng → địa điểm.
// Thêm quốc gia mới: thêm một mục vào WORLD.countries, không cần sửa giao diện.
// Ảnh trong assets/img/ lấy từ Wikimedia Commons (giấy phép mở, xem assets/img/credits.json).
// Ảnh "remote" là ảnh tham chiếu ở trang gốc (không phải giấy phép mở): chỉ hiển thị kèm liên kết nguồn.
window.WORLD = {
  version: 1,
  countries: [
    {
      id: 'tw', name: 'Đài Loan', local: '臺灣', status: 'planned',
      trip: { from: '2027-02-24', to: '2027-03-03', note: '8 ngày 7 đêm, Đài Bắc và vùng lân cận' },
      airports: [{ code: 'TPE', name: 'Đào Viên' }, { code: 'TSA', name: 'Tùng Sơn' }, { code: 'KHH', name: 'Cao Hùng' }],
      center: [25.06, 121.6], zoom: 11,
      cities: [
        { id: 'taipei', name: 'Đài Bắc', local: '台北', center: [25.04, 121.54] },
        { id: 'newtaipei', name: 'Tân Bắc', local: '新北', center: [25.1, 121.7] }
      ],
      places: [
        { id: 'xiangshan', city: 'taipei', name: 'Tượng Sơn', local: '象山', cat: 'city', area: 'Xinyi', time: '1–2 giờ', ll: [25.02813, 121.57536],
          desc: 'Nhìn thành phố từ trên cao, đợi những ánh đèn đầu tiên bật lên.',
          tip: 'MRT Xiangshan, đi bộ tới lối lên núi. Bậc thang khá dốc; mang nước và giày tốt.',
          photos: ['xiangshan-1.jpg', 'xiangshan-2.jpg', 'xiangshan-3.jpg'], map: 'Elephant Mountain Taipei Taiwan' },
        { id: 'taipei101', city: 'taipei', name: 'Taipei 101', local: '台北101', cat: 'city', area: 'Xinyi', time: '2–3 giờ', ll: [25.0340, 121.5645],
          desc: 'Tòa tháp của thành phố, đẹp nhất khi nhìn từ xa lúc trời vừa tối.',
          tip: 'MRT Taipei 101/World Trade Center. Đài quan sát cần mua vé; xem dự báo mây trước khi lên.',
          photos: ['t101-1.jpg', 't101-2.jpg', 't101-3.jpg'], map: 'Taipei 101' },
        { id: 'ximen', city: 'taipei', name: 'Tây Môn Đinh', local: '西門町', cat: 'city', area: 'Wanhua', time: '2–3 giờ', ll: [25.0421, 121.5076],
          desc: 'Phố đi bộ đông vui, nơi bắt đầu những buổi tối đầu tiên ở Đài Bắc.',
          tip: 'MRT Ximen. Đông nhất vào tối cuối tuần.',
          photos: ['ximen-1.jpg', 'ximen-2.jpg', 'ximen-3.jpg'], map: 'Ximending Taipei' },
        { id: 'dihua', city: 'taipei', name: 'Dadaocheng', local: '大稻埕 · 迪化街', cat: 'old', area: 'Datong', time: '2–3 giờ', ll: [25.0558, 121.5099],
          desc: 'Phố buôn trà, những căn nhà cũ và một buổi chiều đi bộ.',
          tip: 'MRT Beimen hoặc Daqiaotou; kết hợp Dihua Street và Sidoli Radio.',
          photos: ['dihua-1.jpg', 'dihua-2.jpg', 'dihua-3.jpg'], map: 'Dihua Street Taipei Taiwan' },
        { id: 'sidoli', city: 'taipei', name: 'Sidoli Radio', local: '小島裡', cat: 'cafe', area: 'Datong', time: '1–2 giờ', ll: [25.05217, 121.51128], approx: true,
          desc: 'Radio, băng cassette và những câu chuyện được lưu lại bằng âm thanh.',
          tip: 'Số 245 Trường An Tây lộ, gần MRT Beimen (lối 2). Nghỉ thứ Hai và thứ Ba. Ảnh là bến Dadaocheng gần đó.',
          photos: ['dadaocheng-1.jpg', 'dadaocheng-2.jpg'],
          remote: { img: 'https://morrisyu.com/taipei/sidoli/sidoli09.jpg', source: 'https://morrisyu.com/sidoli-radio/' },
          map: 'Sidoli Radio Taipei Taiwan' },
        { id: 'fukuang', city: 'taipei', name: 'Fukuang Books', local: '浮光書店', cat: 'books', area: 'Zhongshan', time: '1–2 giờ', ll: [25.05522, 121.52022],
          desc: 'Một hiệu sách nhỏ trong căn nhà cũ, dành cho việc đọc và viết.',
          tip: 'Gần MRT Zhongshan, khu Chifeng Street. Kiểm tra tình trạng hoạt động trước chuyến đi.',
          photos: [],
          remote: { img: 'https://duringmyjourney.com/wp-content/uploads/2022/06/R0011415.jpg', source: 'https://duringmyjourney.com/illuminationbooks/' },
          map: '浮光書店 Taipei Taiwan' },
        { id: 'sounds', city: 'taipei', name: 'Sounds Good', local: '聲色', cat: 'cafe', area: 'Da’an', time: '1–2 giờ', ll: [25.03148, 121.53166], approx: true,
          desc: 'Một quán cà phê dành cho những người yêu âm thanh analog.',
          tip: 'Gần MRT Dongmen, khu Yongkang. Nghỉ thứ Hai. Ảnh là phố Yongkang buổi sáng.',
          photos: ['yongkang-1.jpg', 'yongkang-2.jpg'],
          remote: { img: 'https://catcha-cafes.com/_ipx/w_2048/https%3A/d39q6ogcvefrhy.cloudfront.net/1711442210757-R0002283.jpg', source: 'https://catcha-cafes.com/place/sounds-good-cafe/' },
          map: 'Sounds Good 聲色 Taipei Taiwan' },
        { id: 'wabbit', city: 'taipei', name: 'White Wabbit Records', local: '小白兔唱片', cat: 'music', area: 'Da’an', time: '1–2 giờ', ll: [25.02429, 121.52716],
          desc: 'Lục tìm CD indie Đài Loan, alternative và những bản phát hành hiếm.',
          tip: 'MRT Taipower Building. Xem danh mục trước tại wwr.com.tw; tồn kho có thể thay đổi.',
          photos: [],
          remote: { img: 'https://media.soundoflife.com/articles/1340/IMG_2472_600x600.jpg', source: 'https://zh.soundoflife.com/blogs/places/taiwan-record-store-white-rabbit-records-interview' },
          map: 'White Wabbit Records Taipei Taiwan' },
        { id: 'eslite', city: 'taipei', name: 'Eslite Songyan', local: '誠品生活松菸', cat: 'books', area: 'Xinyi', time: '2–3 giờ', ll: [25.0440, 121.5610],
          desc: 'Sách, nghệ thuật và khu âm nhạc cho một buổi tối không vội.',
          tip: 'Trong khu Songshan Cultural and Creative Park; MRT Sun Yat-sen Memorial Hall.',
          photos: ['eslite-1.jpg', 'eslite-2.jpg'], map: 'Eslite Spectrum Songyan Taipei Taiwan' },
        { id: 'beitou', city: 'taipei', name: 'Thư viện Bắc Đầu', local: '北投圖書館', cat: 'books', area: 'Beitou', time: '1–2 giờ', ll: [25.1365, 121.5063],
          desc: 'Thư viện gỗ giữa công viên xanh, gần khu suối nóng.',
          tip: 'MRT Xinbeitou, đi bộ vài phút. Nghỉ ngày lễ (có thể đóng 01/03/2027). Đây là thư viện, giữ yên lặng.',
          photos: ['beitou-1.jpg', 'beitou-2.jpg', 'beitou-3.jpg'], map: 'Beitou Public Library Taipei Taiwan' },
        { id: 'yang', city: 'taipei', name: 'Dương Minh Sơn', local: '陽明山 · 擎天崗', cat: 'nature', area: 'Shilin', time: '4–6 giờ', ll: [25.1665, 121.5735],
          desc: 'Đồng cỏ, gió núi, sương mù và những con đường xanh.',
          tip: 'Xe buýt từ MRT Jiantan, chuyển tuyến tới Qingtiangang. Kiểm tra thời tiết và đường mòn.',
          photos: ['yang-1.jpg', 'yang-2.jpg', 'yang-3.jpg'], map: 'Qingtiangang Grassland Yangmingshan Taiwan' },
        { id: 'tamsui', city: 'newtaipei', name: 'Đạm Thủy', local: '淡水', cat: 'nature', area: 'Tamsui', time: '2–3 giờ', ll: [25.1700, 121.4390],
          desc: 'Đi bộ bên bờ sông, ăn chút gì đó và ngắm hoàng hôn.',
          tip: 'MRT tuyến đỏ đến Tamsui. Có thể kết hợp Bắc Đầu trong ngày.',
          photos: ['tamsui-1.jpg', 'tamsui-2.jpg', 'tamsui-3.jpg'], map: 'Tamsui Golden Waterfront New Taipei Taiwan' },
        { id: 'jiufen', city: 'newtaipei', name: 'Cửu Phần', local: '九份', cat: 'old', area: 'Ruifang', time: '3–4 giờ', ll: [25.1092, 121.8444],
          desc: 'Những bậc thang nhỏ, quán trà và đèn lồng đỏ giữa sườn núi.',
          tip: 'Xe buýt 965 hoặc tàu tới Ruifang rồi xe buýt. Kết hợp Shifen nếu đủ thời gian.',
          photos: ['jiufen-1.jpg', 'jiufen-2.jpg', 'jiufen-3.jpg'], map: 'Jiufen Old Street New Taipei Taiwan' },
        { id: 'shifen', city: 'newtaipei', name: 'Thác Thập Phần', local: '十分瀑布', cat: 'nature', area: 'Pingxi', time: '2–3 giờ', ll: [25.0490, 121.7870],
          desc: 'Thác nước rộng giữa rừng xanh, gần một tuyến đường sắt cũ.',
          tip: 'Tàu đến Ruifang, chuyển tuyến Pingxi rồi đi bộ từ ga Shifen. Công viên đóng 17:00, nên đi trước Cửu Phần.',
          photos: ['shifen-1.jpg', 'shifen-2.jpg', 'shifen-3.jpg'], map: 'Shifen Waterfall New Taipei Taiwan' }
      ],
      days: [
        ['2027-02-24', 'Chạm đến Đài Bắc', ['ximen']],
        ['2027-02-25', 'Những phố núi', ['shifen', 'jiufen']],
        ['2027-02-26', 'Một ngày xanh', ['yang', 'beitou']],
        ['2027-02-27', 'Old Taipei', ['dihua', 'sidoli', 'fukuang']],
        ['2027-02-28', 'A day for music', ['sounds', 'wabbit', 'eslite']],
        ['2027-03-01', 'Bên dòng sông', ['tamsui']],
        ['2027-03-02', 'City lights', ['taipei101', 'xiangshan']],
        ['2027-03-03', 'Hẹn gặp lại', []]
      ]
    }
    // Ví dụ thêm nước khác sau này:
    // { id: 'jp', name: 'Nhật Bản', local: '日本', status: 'dream', center: [35.68, 139.76], zoom: 10, cities: [], places: [], days: [] }
  ],
  categories: { city: 'Thành phố', old: 'Phố cổ', nature: 'Thiên nhiên', cafe: 'Cà phê', books: 'Hiệu sách', music: 'Đĩa nhạc' }
};
