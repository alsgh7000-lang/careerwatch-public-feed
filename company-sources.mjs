export const companyDirectories = [
  { name: '공정거래위원회 기업집단포털', category: '대기업집단 소속회사', url: 'https://www.egroup.go.kr/egps/wi/stat/kap/psitnCmpnySumryList.do' },
  { name: '중견기업 정보마당', category: '중견기업 확인서 발급기업', url: 'https://www.mme.or.kr/PGPC0010.do' },
];

// An adapter marks a source as scheduled for checks, not as live-verified.
export const companySources = [
  { key: 'samsung', group: '삼성', company: '삼성SDI', industry: '배터리 · ESS', name: '삼성 채용', url: 'https://www.samsungcareers.com/subsid/detail/C31', adapter: 'samsung' },
  { key: 'lg', group: 'LG', company: 'LG에너지솔루션', industry: '배터리 · ESS', name: 'LG Careers', url: 'https://careers.lg.com/apply', adapter: 'lg' },
  { key: 'qcells', group: '한화', company: '한화솔루션 큐셀', industry: '태양광 · 재생에너지', name: '한화솔루션 큐셀부문 채용', url: 'https://qcells.recruiter.co.kr/career/jobs', adapter: 'qcells' },
  { key: 'mobis', group: '현대자동차그룹', company: '현대모비스', industry: '자동차부품 · 전장 · 로보틱스', name: 'MOBIS Careers', url: 'https://careers.mobis.com/jobs', adapter: 'mobis' },
  { key: 'sk-group', group: 'SK', company: 'SK Careers 통합 채용', industry: '기업별 상이', name: 'SK Careers', url: 'https://www.skcareers.com/Recruit', adapter: 'sk' },
  { key: 'hyundai', group: '현대자동차그룹', company: '현대자동차', industry: '자동차 · 모빌리티', name: '현대자동차 인재채용', url: 'https://talent.hyundai.com/apply/applyList.hc?nfGubnC=ac85892205b92e8cecdc87185a3fbf039f04b2a7751ccf0e8a1f547d53b9945a', adapter: 'hyundai' },
  { key: 'cj-group', group: 'CJ', company: 'CJ그룹 메인 채용공고', industry: '기업별 상이', name: 'CJ 인재채용', url: 'https://recruit.cj.net/recruit/ko/main/main/main.fo', adapter: 'cj' },
  { key: 'toss', group: '토스커뮤니티', company: '토스', industry: '금융 · 핀테크', name: '토스 채용', url: 'https://toss.im/career/community/toss', adapter: 'toss' },
  { key: 'kyobobook', group: '교보생명그룹', company: '교보문고', industry: '출판 · 도서 유통', name: '교보문고 채용', url: 'https://ehr.kyobobook.co.kr/recr/recruit_info_1.jsp', adapter: 'kyobobook' },
  { key: 'kia', group: '현대자동차그룹', company: '기아', industry: '자동차 · 모빌리티', name: 'Kia Talent Lounge', url: 'https://career.kia.com/eng/job/jobs.kc' },
  { key: 'autoever', group: '현대자동차그룹', company: '현대오토에버', industry: '자동차 소프트웨어 · IT', name: '현대오토에버 채용', url: 'https://career.hyundai-autoever.com/' },
  { key: 'festo-korea', group: '중견기업 후보', company: '한국훼스토', industry: '산업 자동화', name: 'Festo 채용', url: 'https://www.festo.com/kr/ko/e/careers-id_3685' },
  { key: 'naver-group', group: '네이버', company: '네이버 계열 통합 채용', industry: '기업별 상이', name: 'NAVER Careers', url: 'https://recruit.navercorp.com/rcrt/list.do?lang=ko', adapter: 'naver' },
  { key: 'gc-group', group: 'GC녹십자그룹', company: 'GC녹십자그룹 통합 채용', industry: '제약 · 바이오', name: 'GC녹십자그룹 채용', url: 'https://recruit.gccorp.com/kor/recruit/list', adapter: 'gc' },
  { key: 'dongwon-group', group: '동원', company: '동원그룹 통합 채용', industry: '식품 · 물류', name: '동원그룹 채용', url: 'https://careers.dongwon.com/apply', adapter: 'dongwon' },
  { key: 'kt-group', group: 'KT', company: 'KT그룹 통합 채용', industry: '기업별 상이', name: 'KT그룹 채용', url: 'https://recruit.kt.com/careers', adapter: 'kt' },
  { key: 'dl-enc', group: 'DL', company: 'DL이앤씨', industry: '건설 · 플랜트', name: 'DL이앤씨 PJT 채용', url: 'https://www.dlenc.co.kr/m/careers/job/FieldEmpListPJ.do?cd_mnu=KM070&currentPage=1&searchword=&ynTopList=Y', adapter: 'dl' },
  { key: 'samil-pwc', group: '삼일회계법인', company: '삼일회계법인', industry: '회계 · 세무 · 자문', name: '삼일PwC 수시채용', url: 'https://www.pwc.com/kr/ko/career/experienced.html', adapter: 'pwc' },
  { key: 'samsung-hospital', group: '삼성서울병원', company: '삼성서울병원', industry: '의료 · 병원', name: '삼성서울병원 채용', url: 'https://www.samsunghospital.com/home/recruit/recruitInfo/recruitNotice.do', adapter: 'smc' },
  { key: 'daangn', group: '성장기업', company: '당근', industry: '지역생활 · 플랫폼 · 커머스', name: '당근 채용', url: 'https://careers.daangn.com/jobs/', adapter: 'daangn' },
  { key: 'founders', group: '성장기업', company: '더파운더즈', industry: '뷰티 · 화장품 · 커머스', name: '더파운더즈 채용', url: 'https://thefounders.careers/recruit', adapter: 'founders' },
  { key: 'ab180', group: '성장기업', company: 'AB180', industry: '광고 · 마케팅 기술 · 소프트웨어', name: 'AB180 Careers', url: 'https://recruit.ab180.co/', adapter: 'ab180' },
  { key: 'furiosaai', group: '성장기업', company: '퓨리오사AI', industry: '반도체 · AI · 전자', name: 'FuriosaAI Careers', url: 'https://furiosa.ai/careers', adapter: 'furiosaai' },
  { key: 'coupang', group: '쿠팡', company: '쿠팡', industry: '유통 · 커머스 · 물류', name: '쿠팡 채용', url: 'https://www.coupang.jobs/en/jobs/', adapter: 'coupang' },
  { key: 'krafton', group: '크래프톤', company: '크래프톤', industry: '게임 · 콘텐츠', name: '크래프톤 채용', url: 'https://job-boards.greenhouse.io/krafton', adapter: 'krafton' },
  { key: 'pubg', group: '크래프톤', company: 'PUBG Studios', industry: '게임 · 콘텐츠', name: 'PUBG Studios 채용', url: 'https://job-boards.greenhouse.io/pubgcorporation', adapter: 'pubg' },
  { key: 'moloco', group: '성장기업', company: '몰로코', industry: '광고 · AI · 소프트웨어', name: '몰로코 채용', url: 'https://www.moloco.com/company/careers', adapter: 'moloco' },
  { key: 'delight', group: '성장기업', company: 'delight.ai', industry: 'AI · 소프트웨어', name: 'delight.ai 채용', url: 'https://job-boards.greenhouse.io/get-delight', adapter: 'delight' },
  { key: 'mona-yongpyong', group: '모나용평', company: '모나용평', industry: '관광 · 호텔 · 리조트', name: '모나용평 홈페이지 채용공고', url: 'https://www.yongpyong.co.kr/kor/recruit/announce/list.do', adapter: 'mona-board' },
  { key: 'glm-logistics', group: '지엘엠', company: '지엘엠', industry: '물류 · 운송', name: '지엘엠 홈페이지 채용공고', url: 'https://www.glmlogis.co.kr/board/recruit/', adapter: 'glm-board' },
  { key: 'smrtg', group: '서울도시철도그린환경', company: '서울도시철도그린환경', industry: '환경 · 시설관리 · 철도', name: '서울도시철도그린환경 홈페이지 채용공고', url: 'https://www.smrtg.co.kr/employment/stffPbanList.do', adapter: 'rail-board' },
  { key: 'korea-fujifilm', group: '롯데', company: '한국후지필름', industry: '유통 · 사진 · 문화', name: '한국후지필름 홈페이지 채용공고', url: 'https://company.fujifilm.co.kr/openings' },
  { key: 'yongin-hospital', group: '용인정신병원', company: '용인정신병원', industry: '의료 · 병원', name: '용인정신병원 홈페이지 채용 게시판', url: 'https://www.yonginmh.co.kr/news2/category/3274', adapter: 'hospital-notices' },
  { key: 'soulbrain', group: '중견기업 후보', company: '솔브레인', industry: '반도체 소재 · 화학', name: '솔브레인 채용', url: 'https://www.soulbrain.co.kr/m64.php?tab=1' },
];

export const skAffiliates = [
  { company: 'SK하이닉스', industry: '반도체', names: /SK\s*(?:하이닉스|hynix)/i },
  { company: 'SK이노베이션', industry: '에너지 · 화학', names: /SK\s*(?:이노베이션|innovation)/i },
  { company: 'SK온', industry: '배터리', names: /SK\s*온|\bSK\s+On\b/i },
  { company: 'SK텔레콤', industry: '정보통신', names: /SK\s*(?:텔레콤|telecom)/i },
];
