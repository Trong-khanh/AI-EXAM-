export type SeedSubject = { code: string; nameVi: string };

export type SeedTopic = {
  subjectCode: string;
  code: string;
  nameVi: string;
  parentCode?: string;
};

// Chỉ các môn người dùng ôn thi. Ngữ văn thi tự luận, app chưa chấm được nên chưa có danh mục chủ đề.
export const subjects: SeedSubject[] = [
  { code: "LIT", nameVi: "Ngữ văn" },
  { code: "ENG", nameVi: "Tiếng Anh" },
  { code: "HIS", nameVi: "Lịch sử" },
  { code: "GEO", nameVi: "Địa lí" },
];

type TopicNode = { code: string; nameVi: string; children?: TopicNode[] };

const leaf = (code: string, nameVi: string): TopicNode => ({ code, nameVi });
const node = (
  code: string,
  nameVi: string,
  children: TopicNode[],
): TopicNode => ({ code, nameVi, children });

// Cây Lớp → Phần → Chủ đề theo chương trình GDPT 2018. Mã đầy đủ ghép mã các tầng bằng dấu chấm (L12.KC.CHONG_MY)
// để biết lớp và phần của câu hỏi mà không cần thêm cột vào bảng topics.

// Ngữ pháp xếp theo lớp xuất hiện lần đầu trong bộ sách Global Success; cùng một điểm ngữ pháp có thể được ôn lại ở
// lớp sau. Điểm ngữ pháp đề thi có hỏi nhưng bộ sách không dạy nằm ở CHUNG.NP.
// Dạng bài kỹ năng (đọc hiểu, điền khuyết, sắp xếp) không gắn với một lớp nên nằm trong nhánh CHUNG.
const englishTree: TopicNode[] = [
  {
    code: "L10",
    nameVi: "Lớp 10",
    children: [
      {
        code: "NP",
        nameVi: "Ngữ pháp",
        children: [
          leaf("HIEN_TAI", "Thì hiện tại đơn và hiện tại tiếp diễn"),
          leaf("TUONG_LAI", "Tương lai: will và be going to"),
          leaf("QUA_KHU", "Quá khứ đơn và quá khứ tiếp diễn"),
          leaf("HIEN_TAI_HOAN_THANH", "Thì hiện tại hoàn thành"),
          leaf("BI_DONG", "Câu bị động (kể cả với động từ khuyết thiếu)"),
          leaf("TO_V_V_ING", "Động từ theo sau là to V hoặc V-ing"),
          leaf("SO_SANH", "So sánh hơn và so sánh nhất"),
          leaf("MENH_DE_QUAN_HE", "Mệnh đề quan hệ xác định và không xác định"),
          leaf("GIAN_TIEP", "Câu tường thuật"),
          leaf("DIEU_KIEN_1_2", "Câu điều kiện loại 1 và loại 2"),
          leaf("CAU_GHEP", "Câu ghép và liên từ kết hợp"),
        ],
      },
    ],
  },
  {
    code: "L11",
    nameVi: "Lớp 11",
    children: [
      {
        code: "NP",
        nameVi: "Ngữ pháp",
        children: [
          leaf("DONG_TU_TRANG_THAI", "Động từ chỉ trạng thái"),
          leaf("KHUYET_THIEU", "Động từ khuyết thiếu: must, have to, should"),
          leaf("RUT_GON_MENH_DE", "Cụm phân từ và cụm to V thay mệnh đề"),
          leaf(
            "PHAN_TU_HOAN_THANH",
            "Danh động từ hoàn thành và phân từ hoàn thành",
          ),
          leaf("CAU_CHE", "Câu chẻ (It is/was ... that)"),
          leaf("DONG_TU_NOI", "Động từ nối (linking verbs)"),
          leaf("DANH_TU_GHEP", "Danh từ ghép"),
        ],
      },
    ],
  },
  {
    code: "L12",
    nameVi: "Lớp 12",
    children: [
      {
        code: "NP",
        nameVi: "Ngữ pháp",
        children: [
          leaf("MAO_TU", "Mạo từ"),
          leaf("SO_SANH_KEP", "So sánh kép"),
          leaf("TRUYEN_KHIEN", "Thể truyền khiến (have/get something done)"),
          leaf("WHICH_CA_MENH_DE", "Mệnh đề quan hệ với which thay cả mệnh đề"),
          leaf(
            "MENH_DE_TRANG_NGU",
            "Mệnh đề trạng ngữ chỉ cách thức, kết quả, điều kiện, so sánh",
          ),
        ],
      },
    ],
  },
  {
    code: "CHUNG",
    nameVi: "Kỹ năng chung",
    children: [
      {
        code: "NP",
        nameVi: "Ngữ pháp ngoài sách Global Success",
        children: [
          leaf("HOA_HOP_CHU_VI", "Hòa hợp chủ ngữ và động từ"),
          leaf("QUA_KHU_HOAN_THANH", "Thì quá khứ hoàn thành"),
          leaf("DIEU_KIEN_3_HON_HOP", "Câu điều kiện loại 3 và hỗn hợp"),
          leaf("DAO_NGU", "Đảo ngữ"),
        ],
      },
      {
        code: "NA",
        nameVi: "Ngữ âm",
        children: [leaf("PHAT_AM", "Phát âm"), leaf("TRONG_AM", "Trọng âm")],
      },
      {
        code: "TV",
        nameVi: "Từ vựng",
        children: [
          leaf("TU_LOAI", "Từ loại và cấu tạo từ"),
          leaf("KET_HOP_TU", "Kết hợp từ (collocation) và thành ngữ"),
          leaf("CUM_DONG_TU", "Cụm động từ (phrasal verbs)"),
          leaf("TU_NOI", "Từ nối và từ chỉ dẫn"),
          leaf("GIOI_TU", "Giới từ (kể cả động từ, tính từ đi với giới từ)"),
          leaf("LUONG_TU", "Lượng từ"),
          leaf("NGHIA_TU", "Chọn từ theo nghĩa và ngữ cảnh"),
        ],
      },
      {
        code: "DH",
        nameVi: "Đọc hiểu",
        children: [
          leaf("Y_CHINH", "Ý chính và tiêu đề"),
          leaf("CHI_TIET", "Thông tin chi tiết, đúng hoặc không đúng"),
          leaf("QUY_CHIEU", "Từ quy chiếu"),
          leaf("NGHIA_NGU_CANH", "Từ đồng nghĩa, trái nghĩa trong ngữ cảnh"),
          leaf("DIEN_GIAI", "Diễn giải lại câu trong bài"),
          leaf("SUY_LUAN", "Suy luận và mục đích của tác giả"),
          leaf("CHEN_CAU", "Vị trí chèn câu, tóm tắt đoạn"),
        ],
      },
      {
        code: "DK",
        nameVi: "Điền khuyết",
        children: [leaf("DIEN_CAU", "Điền câu hoặc mệnh đề vào đoạn văn")],
      },
      {
        code: "SX",
        nameVi: "Sắp xếp",
        children: [
          leaf("HOI_THOAI", "Sắp xếp hội thoại"),
          leaf("DOAN_THU", "Sắp xếp đoạn văn, lá thư"),
        ],
      },
    ],
  },
];

// Phần là các chủ đề của chương trình Lịch sử GDPT 2018; lá là nội dung chính trong từng chủ đề.
const historyTree: TopicNode[] = [
  node("L10", "Lớp 10", [
    node("SU_HOC", "Lịch sử và Sử học", [
      leaf("KHAI_NIEM", "Hiện thực lịch sử, nhận thức lịch sử và Sử học"),
      leaf("VAI_TRO", "Vai trò của Sử học với di sản, du lịch và cuộc sống"),
    ]),
    node("VM_TG", "Văn minh thế giới cổ – trung đại", [
      leaf("PHUONG_DONG", "Văn minh Ai Cập, Lưỡng Hà, Ấn Độ, Trung Hoa"),
      leaf("PHUONG_TAY", "Văn minh Hy Lạp – La Mã và Phục hưng"),
      leaf("CACH_MANG_CONG_NGHIEP", "Các cuộc cách mạng công nghiệp"),
      leaf("DONG_NAM_A", "Văn minh Đông Nam Á"),
    ]),
    node("VM_VN", "Văn minh trên đất nước Việt Nam", [
      leaf(
        "VAN_LANG_CHAMPA_PHU_NAM",
        "Văn minh Văn Lang – Âu Lạc, Chăm-pa, Phù Nam",
      ),
      leaf("DAI_VIET", "Văn minh Đại Việt"),
      leaf("DAN_TOC", "Cộng đồng các dân tộc Việt Nam và khối đại đoàn kết"),
    ]),
  ]),
  node("L11", "Lớp 11", [
    node("TG", "Lịch sử thế giới", [
      leaf(
        "CACH_MANG_TU_SAN",
        "Cách mạng tư sản và sự phát triển của chủ nghĩa tư bản",
      ),
      leaf("CHU_NGHIA_XA_HOI", "Chủ nghĩa xã hội từ năm 1917 đến nay"),
      leaf(
        "DOC_LAP_DONG_NAM_A",
        "Quá trình giành độc lập dân tộc ở Đông Nam Á",
      ),
    ]),
    node("VN", "Lịch sử Việt Nam", [
      leaf(
        "CHIEN_TRANH_TRUOC_1945",
        "Chiến tranh bảo vệ Tổ quốc và giải phóng dân tộc trước năm 1945",
      ),
      leaf("CAI_CACH", "Một số cuộc cải cách lớn trước năm 1858"),
      leaf(
        "BIEN_DONG",
        "Bảo vệ chủ quyền, quyền và lợi ích hợp pháp ở Biển Đông",
      ),
    ]),
  ]),
  node("L12", "Lớp 12", [
    node("TG", "Lịch sử thế giới", [
      leaf("LIEN_HOP_QUOC", "Liên hợp quốc"),
      leaf(
        "CHIEN_TRANH_LANH",
        "Trật tự hai cực Ianta, Chiến tranh lạnh và thế giới sau Chiến tranh lạnh",
      ),
      leaf("ASEAN", "ASEAN: những chặng đường lịch sử"),
    ]),
    node("KC", "Cách mạng và kháng chiến từ năm 1945", [
      leaf(
        "THANG_TAM",
        "Cách mạng tháng Tám năm 1945 và quá trình chuẩn bị (1930–1945)",
      ),
      leaf("CHONG_PHAP", "Kháng chiến chống thực dân Pháp (1945–1954)"),
      leaf("CHONG_MY", "Kháng chiến chống Mỹ, cứu nước (1954–1975)"),
      leaf("BAO_VE_TO_QUOC", "Chiến tranh bảo vệ Tổ quốc từ năm 1975 đến nay"),
    ]),
    node("VN", "Việt Nam hiện đại", [
      leaf("DOI_MOI", "Công cuộc Đổi mới từ năm 1986 đến nay"),
      leaf("DOI_NGOAI", "Lịch sử đối ngoại Việt Nam thời cận – hiện đại"),
      leaf("HO_CHI_MINH", "Hồ Chí Minh trong lịch sử Việt Nam"),
    ]),
  ]),
];

// Đề Địa lí từ 2025 không dùng Atlat; kỹ năng biểu đồ và bảng số liệu không gắn với một lớp nên nằm trong CHUNG.
const geographyTree: TopicNode[] = [
  node("L10", "Lớp 10", [
    node("TN", "Địa lí tự nhiên đại cương", [
      leaf("BAN_DO", "Bản đồ và phương pháp biểu hiện"),
      leaf("TRAI_DAT", "Trái Đất và hệ quả chuyển động"),
      leaf("THACH_QUYEN", "Thạch quyển, nội lực và ngoại lực"),
      leaf("KHI_QUYEN", "Khí quyển: nhiệt độ, khí áp, gió, mưa"),
      leaf("THUY_QUYEN", "Thủy quyển"),
      leaf("SINH_QUYEN", "Thổ nhưỡng quyển và sinh quyển"),
      leaf("QUY_LUAT", "Quy luật thống nhất và hoàn chỉnh, quy luật địa đới"),
    ]),
    node("KT", "Địa lí kinh tế – xã hội đại cương", [
      leaf("DAN_SO", "Dân số, cơ cấu dân số và đô thị hóa trên thế giới"),
      leaf("NGUON_LUC", "Nguồn lực và cơ cấu kinh tế"),
      leaf(
        "NONG_NGHIEP",
        "Nông nghiệp, lâm nghiệp, thủy sản thế giới (đại cương)",
      ),
      leaf("CONG_NGHIEP", "Công nghiệp thế giới (đại cương)"),
      leaf("DICH_VU", "Dịch vụ thế giới (đại cương)"),
      leaf("BEN_VUNG", "Môi trường và phát triển bền vững"),
    ]),
  ]),
  node("L11", "Lớp 11", [
    node("KQ", "Kinh tế – xã hội thế giới", [
      leaf(
        "NHOM_NUOC",
        "Sự khác biệt về trình độ phát triển giữa các nhóm nước",
      ),
      leaf("TOAN_CAU_HOA", "Toàn cầu hóa, khu vực hóa và các tổ chức quốc tế"),
      leaf("AN_NINH", "Một số vấn đề an ninh toàn cầu"),
    ]),
    node("QG", "Khu vực và quốc gia", [
      leaf("MY_LATINH", "Khu vực Mỹ La-tinh"),
      leaf("EU", "Liên minh châu Âu"),
      leaf("DONG_NAM_A", "Khu vực Đông Nam Á và ASEAN"),
      leaf("TAY_NAM_A", "Khu vực Tây Nam Á"),
      leaf("HOA_KY", "Hoa Kỳ"),
      leaf("NGA", "Liên bang Nga"),
      leaf("NHAT_BAN", "Nhật Bản"),
      leaf("TRUNG_QUOC", "Trung Quốc"),
      leaf("UC", "Ô-xtrây-li-a"),
      leaf("NAM_PHI", "Cộng hòa Nam Phi"),
    ]),
  ]),
  node("L12", "Lớp 12", [
    node("TN", "Địa lí tự nhiên Việt Nam", [
      leaf("VI_TRI", "Vị trí địa lí và phạm vi lãnh thổ"),
      leaf("NHIET_DOI_GIO_MUA", "Thiên nhiên nhiệt đới ẩm gió mùa"),
      leaf("PHAN_HOA", "Sự phân hóa đa dạng của thiên nhiên"),
      leaf(
        "TAI_NGUYEN_MOI_TRUONG",
        "Sử dụng hợp lí tài nguyên và bảo vệ môi trường",
      ),
    ]),
    node("DC", "Địa lí dân cư Việt Nam", [
      leaf("DAN_SO", "Dân số và phân bố dân cư Việt Nam"),
      leaf("LAO_DONG", "Lao động và việc làm ở Việt Nam"),
      leaf("DO_THI_HOA", "Đô thị hóa ở Việt Nam"),
    ]),
    node("KT", "Địa lí các ngành kinh tế", [
      leaf("CHUYEN_DICH", "Chuyển dịch cơ cấu kinh tế"),
      leaf("NONG_NGHIEP", "Nông nghiệp, lâm nghiệp, thủy sản Việt Nam"),
      leaf("CONG_NGHIEP", "Công nghiệp Việt Nam"),
      leaf("GIAO_THONG", "Giao thông vận tải và bưu chính viễn thông"),
      leaf("THUONG_MAI_DU_LICH", "Thương mại và du lịch"),
    ]),
    node("VG", "Địa lí các vùng kinh tế", [
      leaf("TRUNG_DU_MIEN_NUI_BB", "Trung du và miền núi Bắc Bộ"),
      leaf("DB_SONG_HONG", "Đồng bằng sông Hồng"),
      leaf("BAC_TRUNG_BO", "Bắc Trung Bộ"),
      leaf("DUYEN_HAI_NTB", "Duyên hải Nam Trung Bộ"),
      leaf("TAY_NGUYEN", "Tây Nguyên"),
      leaf("DONG_NAM_BO", "Đông Nam Bộ"),
      leaf("DB_SONG_CUU_LONG", "Đồng bằng sông Cửu Long"),
      leaf("BIEN_DAO", "Kinh tế biển và an ninh quốc phòng ở Biển Đông"),
      leaf("KINH_TE_TRONG_DIEM", "Các vùng kinh tế trọng điểm"),
    ]),
  ]),
  node("CHUNG", "Kỹ năng chung", [
    node("KN", "Kỹ năng địa lí", [
      leaf("BIEU_DO", "Nhận xét và chọn dạng biểu đồ"),
      leaf("BANG_SO_LIEU", "Xử lí bảng số liệu và tính toán"),
    ]),
  ]),
];

// Duyệt theo thứ tự trước: cha luôn đứng trước con, seed dựa vào thứ tự này để lấy id cha.
function flatten(
  subjectCode: string,
  nodes: TopicNode[],
  parentCode?: string,
): SeedTopic[] {
  return nodes.flatMap((node) => {
    const code = parentCode ? `${parentCode}.${node.code}` : node.code;
    return [
      { subjectCode, code, nameVi: node.nameVi, parentCode },
      ...flatten(subjectCode, node.children ?? [], code),
    ];
  });
}

export const topics: SeedTopic[] = [
  ...flatten("ENG", englishTree),
  ...flatten("HIS", historyTree),
  ...flatten("GEO", geographyTree),
];
