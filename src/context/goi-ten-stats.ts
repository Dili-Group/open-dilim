// goi-ten-stats.ts — SINH TỰ ĐỘNG bởi gen-goi-ten-stats.ts, đừng sửa tay.
// UIT-ViNames, 26848 họ tên; ngưỡng ≥95% một giới, ≥10 người.
// Chữ thường NFC. Tên đơn ngăn bằng dấu cách, tên ghép (2 chữ cuối) ngăn bằng dấu phẩy.

export interface NameStatSet {
  readonly male: string;
  readonly female: string;
  /** Đủ người mang tên mà không đạt ngưỡng một giới → biết chắc là KHÔNG đoán được. */
  readonly mixed: string;
  readonly compoundMale: string;
  readonly compoundFemale: string;
  readonly compoundMixed: string;
  /** Chữ gần như chỉ làm họ (đứng đầu ≥ 20 lần đứng cuối) — để đoán thứ tự họ-tên. */
  readonly surnameOnly: string;
}

export const NAME_STATS: { readonly accented: NameStatSet; readonly plain: NameStatSet } = {
  accented: {
    male:
      "bảo bằng chí chiến chương công cường dũng duy đại đạo đạt điền đoàn đô đồng đức hào " +
      "hiển học hồ huấn hùng huy huynh hưng hữu khải khang khiêm khôi kiệt kỳ lâm lân long " +
      "luân luật lực mạnh nam nghị nghĩa nhật nhựt pháp phát phong quang quân quốc sáng sơn " +
      "sỹ tài tân thái thành thắng thiện thịnh thông thống tiến tín toàn toản trí triết " +
      "trọng trung trực trường tuân tuấn tùng vĩ vinh vũ vương",
    female:
      "ánh bích cẩm chi diễm dung duyên đào hằng hoa huyền hương kiều lài lan lệ liên loan " +
      "ly mai mi my nga ngân nguyệt nhi nhung như nữ nương oanh phượng quyên sương thắm " +
      "thoa thơm thuý thúy trang trâm trân trinh tuyền tuyết uyên vân vi vy xuyến yến",
    mixed:
      "ái an anh ân bách bắc bình cảnh châu chinh chính chung cúc cương danh diệp diệu " +
      "dương đài đan đang đăng điệp định đoan đông gia giang giao giàu hà hạ hải hạnh hảo " +
      "hân hậu hiền hiệp hiếu hiệu hoà hòa hoài hoan hoàn hoàng hội hồng hợp huân huệ huỳnh " +
      "hường hy kha khanh khánh khoa khuê khương kiên kim lam lành liêm liễu linh lộc lợi " +
      "luận lương lượng lưu lý mẫn mến minh mỹ na ngà nghi ngoan ngọc nguyên nguyễn nhã " +
      "nhàn nhân nhất nhiên nhơn ninh pha phấn phi phú phúc phụng phước phương quí quy quý " +
      "quyền quyết quỳnh sang sen sinh tâm tấn thạch thanh thao thảo thế thi thiên thọ " +
      "thoại thơ thu thuận thùy thủy thư thức thương thy tiên tiền tình tính tịnh trà triều " +
      "triệu trình trúc truyền tú tuyên tuyến tươi tường văn viên việt vĩnh vỹ xuân xuyên ý " +
      "yên",
    compoundMale:
      "anh dũng,anh duy,anh đức,anh hào,anh khoa,anh kiệt,anh quân,anh tài,anh tú,anh tuấn," +
      "anh vũ,chí bảo,chí cường,chí thanh,chí thành,công danh,công hậu,công minh,công thành," +
      "duy khang,duy khánh,duy phương,duy tân,đại dương,đăng khoa,đăng khôi,đăng quang," +
      "đức anh,đức duy,đức hiếu,đức huy,đức mạnh,đức minh,đức thắng,đức thịnh,đức toàn," +
      "đức trung,gia bảo,gia huy,hải đăng,hải nam,hiếu nghĩa,hoài bảo,hoài nam,hoài phong," +
      "hoàng ân,hoàng duy,hoàng huy,hoàng khang,hoàng long,hoàng minh,hoàng nam,hoàng nhân," +
      "hoàng phong,hoàng phúc,hoàng quân,hoàng sơn,hoàng tuấn,hoàng vũ,hồng sơn,huy hoàng," +
      "huỳnh đức,hữu đức,hữu nghĩa,hữu phúc,hữu phước,hữu tài,hữu thắng,khương duy," +
      "mạnh cường,mạnh hùng,minh chiến,minh cường,minh duy,minh đạt,minh đức,minh hoàng," +
      "minh huy,minh khang,minh khôi,minh long,minh luân,minh mẫn,minh nhật,minh nhựt," +
      "minh quang,minh quân,minh sang,minh tân,minh thành,minh thiện,minh thông,minh thuận," +
      "minh tiến,minh toàn,minh trí,minh triết,minh trung,minh tuấn,ngọc bảo,ngọc duy," +
      "ngọc hải,ngọc quang,ngọc sơn,ngọc thịnh,ngọc tuấn,nhật duy,nhật hào,nhật huy," +
      "nhật nam,nhật quang,nhật tân,nhật tiến,nhật trường,phi hùng,phi long,quang duy," +
      "quang huy,quang khải,quang linh,quang trung,quang trường,quang tuấn,quang vinh," +
      "quốc an,quốc bảo,quốc cường,quốc dũng,quốc duy,quốc đạt,quốc hùng,quốc huy," +
      "quốc khánh,quốc thái,quốc thắng,quốc thịnh,quốc toàn,quốc trung,quốc tuấn,quốc việt," +
      "tấn đạt,tấn lộc,tấn phát,tấn phúc,tấn sang,tấn tài,tấn thành,thái bảo,thành an," +
      "thành công,thanh duy,thành đạt,thanh huy,thanh long,thành luân,thanh nam,thành nam," +
      "thành nhân,thành phát,thanh phong,thanh sơn,thành trung,thanh tuấn,thanh tùng," +
      "thanh vũ,thế anh,thế vinh,tiến dũng,tiến đạt,trọng hiếu,trọng nghĩa,trọng nhân," +
      "trung hậu,trung hiếu,trung kiên,trung nghĩa,trung thành,trung tín,trung trực," +
      "trường giang,trường thịnh,tuấn anh,tuấn kiệt,văn bảo,văn bình,văn chung,văn cường," +
      "văn dũng,văn duy,văn đạt,văn đức,văn hải,văn hiếu,văn hòa,văn hoàng,văn hùng,văn huy," +
      "văn hưng,văn khoa,văn lâm,văn linh,văn long,văn lộc,văn mạnh,văn minh,văn nam," +
      "văn phú,văn phúc,văn quang,văn sang,văn sơn,văn tài,văn tân,văn thái,văn thanh," +
      "văn thành,văn thắng,văn thịnh,văn thuận,văn tiến,văn tình,văn toàn,văn trí," +
      "văn trường,văn tú,văn tuấn,văn tùng,việt anh,việt hoàng,xuân trường,xuân vinh",
    compoundFemale:
      "ánh nguyệt,anh thư,ánh tuyết,bảo châu,bảo trân,bích ngọc,bích trâm,cẩm ly,cẩm thu," +
      "cẩm tiên,cẩm tú,diễm my,diễm quỳnh,diệu hiền,gia hân,hải yến,hoài thương,hoàng oanh," +
      "hoàng yến,hồng đào,hồng hạnh,hồng nhung,hồng thắm,hồng vân,hồng yến,huyền trang," +
      "huyền trân,huỳnh như,hương giang,khánh linh,khánh ly,khánh vy,kiều diễm,kiều oanh," +
      "kiều trang,kiều trinh,kim anh,kim chi,kim cương,kim hương,kim liên,kim loan,kim ngân," +
      "kim ngọc,kim oanh,kim phụng,kim thoa,kim tuyền,kim tuyến,kim yến,lan anh,lệ quyên," +
      "minh trang,mỹ dung,mỹ duyên,mỹ hạnh,mỹ linh,mỹ ngọc,mỹ tiên,ngọc ánh,ngọc bích," +
      "ngọc diễm,ngọc diệu,ngọc dung,ngọc hân,ngọc huyền,ngọc mai,ngọc nhi,ngọc như," +
      "ngọc thảo,ngọc trâm,ngọc trân,ngọc trinh,ngọc tuyền,ngọc yến,như ngọc,như quỳnh," +
      "phi yến,phương anh,phương thanh,phương thảo,phương trinh,phương uyên,quế anh," +
      "quế trân,quỳnh anh,quỳnh hương,quỳnh như,quỳnh trang,thanh hằng,thanh huyền," +
      "thanh mai,thanh ngân,thanh thảo,thanh thùy,thanh thủy,thanh thúy,thanh trúc," +
      "thanh tuyền,thanh vân,thảo nguyên,thảo nhi,thảo quyên,thảo vy,thị bình,thị diễm," +
      "thị diệu,thị duyên,thị giang,thị hà,thị hạnh,thị hằng,thị hiền,thị hoa,thị hồng," +
      "thị huệ,thị huyền,thị hương,thị hường,thị lan,thị lệ,thị loan,thị ly,thị mai,thị nga," +
      "thị ngân,thị ngọc,thị nhi,thị nhung,thị oanh,thị phương,thị phượng,thị quyên,thị tâm," +
      "thị thanh,thị thảo,thị thắm,thị thủy,thị thúy,thị thương,thị trang,thị trinh," +
      "thị tuyết,thị vân,thị yến,thu hà,thu hằng,thu hiền,thu huyền,thu nga,thu ngân," +
      "thu phương,thu sương,thu thảo,thu thủy,thu trang,thu uyên,thúy an,thùy dung," +
      "thùy dương,thúy hằng,thúy kiều,thùy linh,thúy nga,thủy tiên,thùy trang,thúy vân," +
      "thúy vi,thúy vy,trà my,trúc linh,trúc ly,tú anh,tú trinh,tuyết mai,tuyết nga," +
      "tuyết ngân,tuyết nhi,tuyết nhung,tường vi,tường vy,vân anh,xuân mai,yến linh,yến nhi," +
      "yến vy",
    compoundMixed:
      "anh minh,bảo ngọc,bảo trâm,bích tuyền,cẩm nhung,cẩm vân,gia linh,gia phúc,hoài linh," +
      "hoài thu,hoàng anh,hoàng giang,hoàng phương,hồng loan,hồng ngọc,hồng phúc,hữu trí," +
      "khánh duy,kim phượng,kim thảo,minh anh,minh châu,minh hiếu,minh kha,minh khoa," +
      "minh ngọc,minh nguyệt,minh phúc,minh phương,minh tâm,minh thắng,minh thi,minh thư," +
      "minh tú,mỹ huyền,mỹ lệ,mỹ trinh,ngọc an,ngọc anh,ngọc châu,ngọc duyên,ngọc giàu," +
      "ngọc hà,ngọc hiền,ngọc hiếu,ngọc hòa,ngọc linh,ngọc minh,ngọc sang,ngọc tâm,ngọc tân," +
      "ngọc thiện,ngọc trang,nhật anh,nhật linh,nhật minh,như thảo,như ý,phương dung," +
      "phương linh,phương nam,quang minh,quốc anh,thái bình,thái dương,thanh bình,thanh hà," +
      "thanh hải,thanh hiền,thanh hiếu,thanh hoàng,thanh hồng,thanh hương,thanh lâm," +
      "thành long,thanh nga,thanh nguyên,thanh nhã,thanh nhàn,thanh nhân,thanh phương," +
      "thanh sang,thành tài,thanh tâm,thanh tú,thanh xuân,thị dung,thị linh,thiên ân," +
      "thiện nhân,thiên trang,thu hồng,thu hương,trung nguyên,trường an,tuấn vũ,xuân hương," +
      "xuân quỳnh",
    surnameOnly:
      "bùi bạch cao chau chu chế cáp h huỳnh hồ hứa k lã lê lư lại lục lữ mã nay nguyê " +
      "nguyễn ngô nông phan phùng phạm phạmvăn quách thị trương trần trịnh tô tăng tạ tống " +
      "từ vòng võ đinh điểu đoàn đàm đàng đậu đặng đỗ",
  },
  plain: {
    male:
      "bao chien chuong cong dat do du duc duy ho hoc hung huu huy khai khang khiem khoi " +
      "kiet ky long luan luat luc manh nam nghia nhat nhut phap phat phong quan quang quoc " +
      "son sy tai tan thai thang thinh thong tin toan tri triet trong trung truong tuan " +
      "tung vinh vu vuong",
    female:
      "bich diem duyen hang huyen kieu lien loan mai mi nga ngan nguyet nhi nhu nhung nu " +
      "nuong oanh suong thuy tram trang tuyet uyen yen",
    mixed:
      "ai an anh bac bach bang binh cam canh chau chi chinh chung cuc cuong dai dan dang " +
      "danh dao di dien diep dieu dinh doan dong dung duong gia giang giao giau ha hai han " +
      "hanh hao hau hien hiep hieu hoa hoai hoan hoang hoi hong hop huan hue huong huynh hy " +
      "kha khanh khoa khue khuong kien kim lai lam lan lanh le liem lieu linh loc loi luong " +
      "luu luyen ly man men minh my na nghi ngoan ngoc nguyen nha nhan nhien nho nhon ninh " +
      "pha phan phi phu phuc phung phuoc phuong qui quy quyen quyet quynh sang sen sinh tam " +
      "tay thach tham than thanh thao the thi thien tho thoa thoai thom thu thuan thuc " +
      "thuong thy tien tiep tinh tra tran trieu trinh truc truyen tu tue tuoi tuong tuyen " +
      "ty van vi vien viet vy xuan xuyen y",
    compoundMale:
      "anh duc,anh duy,anh hao,anh huy,anh khoa,anh kiet,anh quan,anh tai,anh tu,anh tuan," +
      "anh vu,chi bao,chi cuong,chi thanh,chi thien,cong danh,cong hau,cong minh,cong thanh," +
      "dai duong,dang khoa,dang khoi,dang quang,duc anh,duc duy,duc hieu,duc huy,duc manh," +
      "duc minh,duc thang,duc thinh,duc toan,duc trung,duy khang,duy khanh,duy phuong," +
      "duy tan,gia bao,gia huy,hai dang,hai nam,hieu nghia,hoai bao,hoai nam,hoai phong," +
      "hoang duy,hoang huy,hoang khang,hoang long,hoang minh,hoang nam,hoang nhan," +
      "hoang phong,hoang phuc,hoang quan,hoang son,hoang tuan,hoang vu,hong son,huu duc," +
      "huu hung,huu loc,huu nghia,huu nhan,huu phuc,huu phuoc,huu tai,huu thang,huy hoang," +
      "huynh duc,khuong duy,manh cuong,manh hung,minh chien,minh cuong,minh dat,minh duc," +
      "minh duy,minh hoang,minh hung,minh huy,minh khang,minh khoi,minh long,minh man," +
      "minh nhat,minh nhut,minh quan,minh quang,minh sang,minh tan,minh thien,minh thong," +
      "minh thuan,minh toan,minh tri,minh triet,minh trung,minh tuan,ngoc bao,ngoc duy," +
      "ngoc hai,ngoc hung,ngoc quang,ngoc son,ngoc thinh,ngoc tuan,nhat duy,nhat hao," +
      "nhat huy,nhat nam,nhat quang,nhat tan,nhat truong,phi hung,phi long,quang duy," +
      "quang huy,quang khai,quang linh,quang trung,quang truong,quang tuan,quang vinh," +
      "quoc an,quoc bao,quoc cuong,quoc dat,quoc dung,quoc duy,quoc hung,quoc huy," +
      "quoc khanh,quoc thai,quoc thang,quoc thinh,quoc toan,quoc trung,quoc tuan,quoc viet," +
      "tan dat,tan loc,tan phat,tan phuc,tan sang,tan tai,tan thanh,thai bao,thanh cong," +
      "thanh danh,thanh dat,thanh duy,thanh hung,thanh huy,thanh loc,thanh luan,thanh nam," +
      "thanh phat,thanh phong,thanh phuc,thanh son,thanh tai,thanh tan,thanh tin,thanh toan," +
      "thanh trung,thanh tuan,thanh tung,thanh vu,the anh,the vinh,tien dat,tien dung," +
      "trong hieu,trong nghia,trong nhan,trung hau,trung hieu,trung kien,trung nghia," +
      "trung thanh,trung tin,trung truc,truong giang,truong thinh,tuan anh,tuan kiet," +
      "van bao,van binh,van chung,van cuong,van dat,van dong,van duc,van dung,van duy," +
      "van hai,van hien,van hieu,van hoa,van hoang,van hung,van huy,van khoa,van lam," +
      "van linh,van loc,van long,van manh,van minh,van nam,van nhat,van phong,van phu," +
      "van phuc,van quan,van quang,van sang,van son,van tai,van thai,van thang,van thanh," +
      "van thien,van thinh,van thuan,van thuong,van tien,van tinh,van toan,van tri," +
      "van truong,van tu,van tuan,van tung,viet anh,viet hoang,xuan truong,xuan vinh",
    compoundFemale:
      "anh nguyet,anh thu,anh thy,anh tuyet,bao chau,bao tran,bich ngoc,bich phuong," +
      "bich thuy,bich tram,cam ly,cam thu,cam tien,cam tu,diem huong,diem my,diem quynh," +
      "dieu hien,gia han,hai yen,hoai thuong,hoang oanh,hoang yen,hong anh,hong dao," +
      "hong hanh,hong nhung,hong tham,hong yen,huong giang,huyen tran,huyen trang,huynh nhu," +
      "khanh linh,khanh ly,khanh vy,kieu diem,kieu oanh,kieu trang,kieu trinh,kim anh," +
      "kim chi,kim cuong,kim hue,kim huong,kim lien,kim loan,kim ngan,kim ngoc,kim oanh," +
      "kim phung,kim phuong,kim thoa,kim thuy,kim tuyen,kim yen,lan anh,le quyen,my dung," +
      "my duyen,my hanh,my linh,my ngoc,my tien,ngoc bich,ngoc diem,ngoc dieu,ngoc han," +
      "ngoc huyen,ngoc mai,ngoc my,ngoc nhi,ngoc nhu,ngoc tram,ngoc tran,ngoc yen,nhu hao," +
      "nhu ngoc,nhu quynh,phi yen,phuong anh,phuong thanh,phuong thao,phuong thuy," +
      "phuong trinh,phuong uyen,que anh,que tran,quynh anh,quynh huong,quynh nhu," +
      "quynh trang,thanh hang,thanh huyen,thanh mai,thanh ngan,thanh thuy,thanh truc," +
      "thanh tuyen,thao nguyen,thao nhi,thao quyen,thao vy,thi anh,thi binh,thi diem," +
      "thi dieu,thi duyen,thi giang,thi ha,thi hang,thi hanh,thi hien,thi hoa,thi hong," +
      "thi hue,thi huong,thi huyen,thi lan,thi le,thi loan,thi ly,thi mai,thi nga,thi ngan," +
      "thi ngoc,thi nhi,thi nhung,thi oanh,thi phuong,thi quyen,thi tam,thi tham,thi thanh," +
      "thi thao,thi thu,thi thuong,thi thuy,thi trang,thi trinh,thi tuyet,thi van,thi yen," +
      "thu ha,thu hang,thu hien,thu huyen,thu nga,thu ngan,thu phuong,thu suong,thu thao," +
      "thu thuy,thu trang,thu uyen,thuy an,thuy diem,thuy dung,thuy duong,thuy duyen," +
      "thuy hang,thuy kieu,thuy linh,thuy nga,thuy ngan,thuy tien,thuy trang,thuy van," +
      "thuy vi,thuy vy,tra my,truc linh,truc ly,truc phuong,tu anh,tu trinh,tuong vi," +
      "tuong vy,tuyet mai,tuyet nga,tuyet ngan,tuyet nhi,tuyet nhung,tuyet trinh,xuan mai," +
      "yen linh,yen nhi,yen vy",
    compoundMixed:
      "anh dung,anh minh,bao ngoc,bao tram,bich tuyen,cam nhung,cam van,gia linh,gia phuc," +
      "hoai linh,hoai thu,hoang an,hoang anh,hoang giang,hoang lam,hoang phuong,hong loan," +
      "hong ngoc,hong phuc,hong phuong,hong van,huu dang,huu tri,khanh duy,kim thanh," +
      "kim thao,minh anh,minh chau,minh hien,minh hieu,minh kha,minh khoa,minh luan," +
      "minh ngoc,minh nguyet,minh phuc,minh phuong,minh tam,minh thang,minh thanh,minh thi," +
      "minh thu,minh thuy,minh tien,minh trang,minh tu,minh tuyen,my huyen,my le,my trinh," +
      "ngoc an,ngoc anh,ngoc chau,ngoc diep,ngoc dung,ngoc duyen,ngoc giau,ngoc ha," +
      "ngoc hien,ngoc hieu,ngoc hoa,ngoc linh,ngoc minh,ngoc phuong,ngoc quyen,ngoc sang," +
      "ngoc tam,ngoc tan,ngoc tham,ngoc thanh,ngoc thao,ngoc thien,ngoc thuy,ngoc tien," +
      "ngoc trang,ngoc trinh,ngoc tu,ngoc tuyen,nhat anh,nhat linh,nhat minh,nhat tien," +
      "nhu thao,nhu y,phuong dung,phuong linh,phuong nam,quang minh,quoc anh,thai binh," +
      "thai duong,thanh an,thanh binh,thanh dung,thanh ha,thanh hai,thanh hien,thanh hieu," +
      "thanh hoa,thanh hoang,thanh hong,thanh huong,thanh lam,thanh long,thanh minh," +
      "thanh nga,thanh nguyen,thanh nha,thanh nhan,thanh nhi,thanh phu,thanh phuong," +
      "thanh sang,thanh tam,thanh thao,thanh thu,thanh tien,thanh tinh,thanh tu,thanh van," +
      "thanh vinh,thanh xuan,thi dung,thi linh,thien an,thien nhan,thien trang,thu hong," +
      "thu huong,trung nguyen,truong an,tuan vu,van anh,van hao,van hau,van khanh,van tan," +
      "viet hung,xuan huong,xuan quynh",
    surnameOnly:
      "bui cao cap che chu do h ho hua k ksor le ma nay ngo nguye nguyen nong pham phamvan " +
      "phan quach ta to tran vo",
  },
};
