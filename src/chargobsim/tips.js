// Tooltip texts of the sandbox (Turkish). Each entry: title, what, and
// optionally up / down (effect of raising / lowering), note (traps, links to
// other dials). Keep them true to src/sim/Chargob*.js.

export const GROUPS = {
  'Genel': {
    what: 'Sürünün bütününü etkileyen üç ana düğme. Önce ince ayar yapmak yerine bunlarla genel karakteri bul.'
  },
  'Goblinlerin yeri (öne geçme)': {
    what: 'Goblinler sürünün çevresinde bir YAY üzerinde eşit aralıklı slotlara dizilir. Sürerken (yürüme, saldırı, savaş) yay arkaya toplanır ve yalnız arkadaki goblin iter. Goblinler düşmanın içine girmez. Kesikli beyaz çizgi bu yayın sınırı, sarı iki çizgi goblinsiz ön açıklığın kenarları. Bu gruptakiler yayın şeklini, yerini ve goblinlerin oraya nasıl gittiğini belirler.'
  },
  'Beast hareketi': {
    what: 'Beast kendi isteğiyle yürümez. Hızı şu kuvvetlerin toplamıdır: toplanma + ayrılma + goblin itmesi + pushback + titreşim + korku, eksi sürtünme. Beast asla yan yürümez: önce hız yönüne döner, sonra yürür.'
  },
  'Sakin yürüyüş (yalpalamama)': {
    what: 'Yürüyen veya saldıran sürü yüksek panikte değilse beastler sağa sola kaçmaz: pushback ve titreşim kapanır, yana hız sönümlenir, ileri hız beast yürüyüşünü geçmez.'
  },
  'Başıboş beast': {
    what: 'Yakınında hiç goblin olmayan beast dağılır (stray olur) ve arada rastgele bir yöne charge atıp birlikten temelli ayrılır. Terk edilen beastler ve goblinsiz kalan sürü de böyle davranır. Dövüşen beast sayılmaz.'
  },
  'Yürüyüş': {
    what: 'Yürüme emrinin ne zaman bittiği ve hedefe yaklaşırken yavaşlama.'
  },
  'Savaş ve korku': {
    what: 'Düşman yakındayken sürünün davranışı. DİKKAT: korku ayarları yalnızca goblin sayısı yetersizken işler. Varsayılan eşiklerle beast başına 2 veya daha fazla goblin varsa korku sıfırdır (36 goblin / 12 beast = 3). Korkuyu denemek için goblin sayısını azalt.'
  },
  'Stray': {
    what: 'İki komşu goblinin oluşturduğu hattı dışarı doğru delen beast sürüden kopar (turuncu görünür). Savaşmaz, sürüyü etkilemez, dolaşır. Bir goblin (mavi çerçeve) yanına gidip onu sürüye geri getirir.'
  }
};

export const TIPS = {
  // --- toggles ---
  noFront: {
    title: 'Goblinler ön açıklığa girmez',
    what: 'Açıkken: bir goblin yer değiştirirken sürünün tam önünden asla geçmez, hep arkadan dolaşır. Açıklığın içinde kalmışsa kendi tarafından arkaya yönelir.',
    down: 'Kapalıyken goblin slotuna en kısa yoldan gider; bu yol sürünün önünden, yani düşmanın dibinden geçebilir.',
    note: 'Dönüşlerde yay döndüğü için ön tarafta kalan goblinler yine de bir süre önde görünür. Bu anahtar onları ışınlamaz, sadece yollarını seçer.'
  },
  turnFirst: {
    title: 'Önce dön, sonra yürü',
    what: 'Açıkken yeni yürüme emrinde sürü olduğu yerde hedefe döner, hizalanınca (yaklaşık 6 derece) yürür. Dönerken beastler itilmez.',
    down: 'Kapalıyken (varsayılan) dönerek yürür, geniş bir kavis çizer.',
    note: 'Savaşta "Savaşta baskı sürsün" açık olsa bile, dönüş beklerken itme yapılmaz.'
  },
  autoFace: {
    title: 'Boştayken düşmana dön',
    what: 'Emri olmayan sürü savaş algısındaysa ön açıklığını yakındaki düşmanların ortalama konumuna çevirir. Yani goblin yayı düşmanın karşı tarafında kalır.',
    down: 'Kapalıyken sürü son yönünde kalır; yandan veya arkadan gelen düşman doğrudan goblinlere ulaşır.'
  },
  combatPush: {
    title: 'Savaşta baskı sürsün',
    what: 'Açıkken savaş sırasında goblinlerin itmesi en az "Savaşta min baskı" kadar olur; duran sürü bile itilmeye devam eder.',
    down: 'Kapalıyken hedefe varmış veya boşta duran sürü savaşta itilmez: pushback ve titreşim de durur, beastler daha sakin kalır.'
  },
  selfSave: {
    title: 'Goblin dibindeki düşmana vurur',
    what: 'Açıkken bir düşman goblinin dibine (1,6 m) gelirse o goblin hedef alıp karşılık verebilir. Goblin kendisi düşmana yürümez.',
    down: 'Kapalıyken yaydaki goblinler hiç hedef seçmez (zaten dövüşte olanlar hariç) ve vurulurken seyreder.'
  },
  beastFirst: {
    title: 'Düşman önce beaste vurur',
    what: 'Açıkken düşman hedef seçerken sürüdeki goblinleri olduğundan uzakmış gibi görür; beastleri tercih eder. Ne kadar uzak sayılacağı "Goblin hedef cezası" ile ayarlanır.',
    down: 'Kapalıyken düşman en yakın hedefe saldırır; öndeki goblinler daha çok ölür.',
    note: 'Bir tercih, yasak değil: yakında beast yoksa goblin yine hedef olur.'
  },
  fear: {
    title: 'Korku',
    what: 'Açıkken, goblin sayısı yetersizse beastler yakındaki düşmandan uzaklaşmaya çalışır. Goblin yeterliyse hiçbir etkisi yoktur.',
    down: 'Kapalıyken beastler goblin kalmasa da korkmaz.'
  },
  handlerValue: {
    title: 'Goblin ölümü sürüyü sarsar',
    what: 'Açıkken her goblin ölümü "şok" ekler. Şok korkuyu çarpar ve zamanla söner. Beast ölümü şok yaratmaz.',
    note: 'Şok yalnızca korkuyu büyütür; kontrol tamsa (yeterli goblin) korku zaten sıfır olduğu için etkisi görünmez.'
  },
  strayOn: {
    title: 'Stray',
    what: 'Açıkken goblin hattını delen beast sürüden kopar.',
    down: 'Kapalıyken kimse kopmaz ve mevcut strayler hemen sürüye döner.'
  },

  // --- general ---
  speedMult: {
    title: 'Sürü hızı çarpanı',
    what: 'Sürünün TÜM zamanını hızlandırır veya yavaşlatır: yürüyüş, dönüş, kuvvetler, goblin koşusu birlikte. Davranışın şekli aynı kalır, sadece tempo değişir. 1 = sürü kabaca beast yürüme hızında ilerler.',
    up: 'Daha hızlı ve tepkisel sürü; goblinler gerçekte daha hızlı koşar.',
    down: 'Ağır, yavaş tepki veren sürü.',
    note: '"Tempo yavaş" şikayetinin doğru düğmesi budur. Tek tek hızları büyütmek davranışı bozar. Şok sönmesi ve savaş statları bundan etkilenmez.'
  },
  panic: {
    title: 'Panik',
    what: 'Sürünün huysuzluğu. Aynı anda üç şeyi çarpar: pushback (itilen sürünün genişlemesi), beastlerin yakındaki goblini geri itmesi ve rastgele titreşim.',
    up: 'Sürü şişer, kıpır kıpır olur, goblinler daha çok geri itilir; stray ihtimali artar.',
    down: 'Sıkı ve sakin sürü. 0 = pushback, geri itme ve titreşim yok.',
    note: 'Goblinler çok içeri giriyorsa artır.'
  },
  power: {
    title: 'İtme gücü',
    what: 'Goblinlerin beastlere uyguladığı itmenin çarpanı ("Goblin itme kuvveti" x bu değer). Goblinin koşu hızını etkilemez.',
    up: 'Beastler daha kararlı sürülür, ama sert itilen sürü savrulabilir ve hattı delebilir.',
    down: 'Sürü zor yürür; çok düşükte yerinde sayar.'
  },

  // --- handler positions ---
  openAngle: {
    title: 'Ön açıklık (dururken)',
    what: 'Emri ve düşmanı olmayan sürünün önünde goblinsiz bırakılan açı (radyan). Goblinler kalan açıya eşit aralıkla dizilir. 2,2 = 126°, 3,14 = 180° (yarım daire arkada), 3,4 = 195°.',
    up: 'Yay geriye toplanır, goblinler öne daha az geçer, aralarındaki mesafe daralır. Yanlar daha açık kalır.',
    down: 'Goblinler sürüyü önden de sarar; öndekiler düşmana ilk ulaşan olur.',
    note: 'Yürürken ve savaşta bunun yerine "Açıklık, sürerken" geçerlidir.'
  },
  driveOpenAngle: {
    title: 'Ön açıklık (sürerken)',
    what: 'Yürürken, saldırırken ve savaşta kullanılan açıklık. 3,6 = 206°: goblinler sürünün arkasındaki yayda kalır.',
    up: 'Hepsi tam arkada toplanır; öne hiç geçmez, yanlardan sürü daha kolay açılır.',
    down: 'Yanları ve önü de sarar; goblinler öne geçer.',
    note: '"Dururken" değerinden küçük olamaz (büyük olan kullanılır).'
  },
  keepOff: {
    title: 'Düşmandan uzak dur',
    what: 'Hiçbir goblin bir düşmana bundan fazla yürüyerek yaklaşmaz; düşman yaklaşırsa geri çekilir. Stray getiren ve dürten goblinler de buna uyar.',
    up: 'Goblinler daha güvende; arkadan itme menzilinin dışında kalırlarsa saldırı zayıflar.',
    down: 'Daha yakından sürerler. 0 = sınır yok.',
    note: 'Düşman goblinden hızlıysa yine yetişebilir.'
  },
  keepSoft: {
    title: 'Yaklaşırken fren payı',
    what: 'Uzak durma sınırının dışındaki bu şeritte goblin düşmana yaklaşmayı kademeli keser.',
    up: 'Yumuşak, erken fren.',
    down: 'Sınıra kadar tam hız, sertçe durur.'
  },
  calmSideDamp: {
    title: 'Yana hız sönümü',
    what: 'Sakin yürüyen beastin yana hızı ne kadar çabuk söndürülür.',
    up: 'Düz çizgide yürür.',
    down: 'Daha serbest, yalpalar.'
  },
  calmSideMax: {
    title: 'Kalan yana hız',
    what: 'Sakin beaste bırakılan en yüksek yana hız (toplanma ve ayrılma için).',
    up: 'Daha çok sağa sola kayar.',
    down: '0 = hiç kaymaz; üst üste binen beastler zor açılır.'
  },
  panicFear: {
    title: 'Yüksek panik: korku eşiği',
    what: 'Beastin korkusu bunu geçerse sakinlik biter: yalpalar, dağılabilir.',
    up: 'Korkuya rağmen düz yürür.',
    down: 'Az korkuyla bile huysuzlanır.',
    note: 'Goblin yeterliyse korku zaten sıfır.'
  },
  panicShock: {
    title: 'Yüksek panik: şok eşiği',
    what: 'Goblin ölümlerinden biriken şok bu değere gelirse bütün sürü sakinliğini kaybeder. Her ölüm "Ölüm şoku" kadar ekler.',
    up: 'Çok kayba dayanır.',
    down: 'Birkaç ölümde dağılır. 0 = hiç sakin olmaz.'
  },
  fetchFrac: {
    title: 'Getiren goblin oranı',
    what: 'Aynı anda stray peşine gidebilecek goblinlerin en fazla oranı (en az 1 goblin). Her strayin bir goblini olur.',
    up: 'Strayler daha çabuk toplanır, sürüyü süren azalır.',
    down: 'Strayler sıraya girer.'
  },
  fetchReach: {
    title: 'Yakalama menzili',
    what: 'Goblin straye bu kadar yaklaşınca stray onunla sürüye dönmeye başlar.',
    up: 'Uzaktan yakalar.',
    down: 'Dibine gitmesi gerekir.'
  },
  fetchSpeed: {
    title: 'Getirilen stray hızı',
    what: 'Yakalanmış strayin sürüye dönüş hızı.',
    up: 'Çabuk döner.',
    down: 'Yürüyen sürüye yetişemeyebilir (sürü yürüyüşü yaklaşık 20).'
  },
  fetchEnemyR: {
    title: 'Düşman dibinden alma',
    what: 'Bir düşmana bundan yakın straye goblin gönderilmez.',
    up: 'Goblinler daha temkinli.',
    down: 'Düşman içindeki strayi de almaya gider ("uzak dur" sınırı yine geçerli).'
  },
  loneRange: {
    title: 'Yakında goblin menzili',
    what: 'Bu mesafede hiç goblin yoksa beast başıboş sayılır.',
    up: 'Beastler daha uzaktan tutulur, zor kaçar.',
    down: 'Biraz uzaklaşan beast başıboş kalır; sağlam sürüde bile kaçaklar olabilir.'
  },
  loneDelay: {
    title: 'Yalnız kalma süresi',
    what: 'Beast bu kadar oyun saniyesi yalnız kalırsa dağılır ve charge atabilir.',
    up: 'Getiren gobline yetişme fırsatı çok.',
    down: 'Hemen dağılır.'
  },
  loneChargePct: {
    title: 'Charge şansı',
    what: 'Başıboş beastin her saniye rastgele yöne charge atma yüzdesi. Charge atan beast birliğe dönmez.',
    up: 'Çabuk kaçıp giderler.',
    down: '0 = sadece dolaşır.'
  },
  moveOffset: {
    title: 'Yürürken ileri kayma',
    what: 'Yürüme sırasında goblin yayının merkezi sürü merkezinden bu kadar ÖNE kaydırılır. Böylece arkadaki goblinler sürüye yaklaşıp iter, öndekiler uzaklaşır. Dururken veya sert dönerken kayma azalır.',
    up: 'Arkadan daha güçlü itme, ama yayın ön uçları sürünün çok önüne taşar.',
    down: 'Goblinler öne taşmaz, fakat arkadan itme zayıflar.',
    note: 'Varsayılan 0. Artırırsan goblinler yine öne taşar.'
  },
  ringMargin: {
    title: 'Sürüye mesafe',
    what: 'Yayın yarıçapı, her yönde o yöndeki en dıştaki beast + bu paydır.',
    up: 'Goblinler daha uzakta durur: daha az eziliş ve daha az itme (itme menzilinin dışında kalırlarsa sürü yürümez). Goblinler arasında boşluk büyür.',
    down: 'Goblinler sürünün dibinde: güçlü itme, daha çok sıkışma ve geri itilme.',
    note: '"Goblin itme menzili" değerinden belirgin şekilde küçük olmalı.'
  },
  look: {
    title: 'Yay ileri bakış',
    what: 'Slotu bu açıdan daha uzaktaki goblin doğrudan slota koşmaz; yay üzerinde bu kadar ilerideki ara noktaya yönelir ve böylece sürünün çevresinden dolaşır.',
    up: 'Kestirmeden gider: daha hızlı yetişir ama sürünün içine daha çok yaklaşır.',
    down: 'Yayı yakından izler: güvenli ama yavaş dolaşır.'
  },
  detourExtra: {
    title: 'Dolaşma payı',
    what: 'Slotuna uzak olup dolaşan goblinin yaydan ne kadar daha dışarıdan geçtiği (en az: ortalama sürü yarıçapı + mesafe + bu pay).',
    up: 'Dolaşan goblin sürüyü daha az rahatsız eder, yolu uzar.',
    down: 'Yayın üzerinden, beastlere yakın geçer.'
  },
  handSpeed: {
    title: 'Goblin max hız',
    what: 'Yaydaki goblinin en yüksek hızı. Goblinin kendi stat hızının yerine geçer (sadece yayda). 20 px/s sürünün yürüyüş hızıdır, yani 170 = yürüyüşün 8,5 katı. Dövüşen veya kızdırma yapan goblini etkilemez.',
    up: 'Goblinler slotlarına çabuk yetişir; dönüşlerde fırlıyor gibi görünebilirler.',
    down: 'Daha doğal koşu, ama dönüşlerde yay geride kalır, boşluk oluşur ve stray artar (prototipte 60 iken dönüş başına 3-6 stray).',
    note: 'Düşürürsen "Birlik dönüş hızı" değerini de düşür.'
  },
  handSteer: {
    title: 'Slota takip sertliği',
    what: 'Goblinin hızı = hedefe uzaklık x bu değer (max hızla sınırlı).',
    up: 'Slotuna yapışır; küçük kaymalarda bile sert düzeltir.',
    down: 'Yumuşak ve gecikmeli takip; yay esner.'
  },
  headTurn: {
    title: 'Birlik dönüş hızı',
    what: 'Sürünün yön değiştirme hızı (radyan / sim saniyesi). Goblinler slotlarından geride kaldıkça dönüş kendiliğinden yavaşlar (paneldeki "yay gecikmesi").',
    up: 'Emre çabuk döner; goblinler yetişemez, öne sarkar, stray artar.',
    down: 'Geniş ve düzenli dönüş, goblinler yerini korur.'
  },
  backR: {
    title: 'Beast itme menzili',
    what: 'Bir beaste bu mesafeden yakın goblin geriye itilir.',
    up: 'Goblinler sürüden daha erken uzak tutulur.',
    down: 'Goblinler beastlerin içine kadar girebilir.',
    note: 'Gücü "Beast itme gücü" ve "Panik" belirler.'
  },
  backK: {
    title: 'Beast itme gücü',
    what: 'Menzile giren goblinin geri itilme sertliği. Yakınlaştıkça artar, "Panik" ile çarpılır.',
    up: 'Goblinler beastlerden sekerek uzak durur.',
    down: '0 = goblinler beastlerin içinden geçebilir.'
  },

  // --- beasts ---
  beastSpeed: {
    title: 'Beast max hız',
    what: 'Sürü içindeki beast hızının tavanı (charge hariç). 20 px/s normal yürüyüş; bu yalnızca savrulma anlarının sınırı.',
    up: 'İtilen beast daha ileri fırlayabilir, hattı delmesi kolaylaşır.',
    down: 'Uslu sürü; 20 civarına inerse yürüyüş de yavaşlar.'
  },
  beastDrag: {
    title: 'Sürtünme',
    what: 'Beast hızının sönme oranı. Kuvvet kesilince ne kadar çabuk durduğu.',
    up: 'Hemen yavaşlar; sürü daha az kayar, daha yavaş yürür.',
    down: 'Momentum birikir, sürü savrulur ve hedefi aşabilir.'
  },
  cohesion: {
    title: 'Toplanma',
    what: 'Her beasti sürü merkezine çeken kuvvet; merkezden uzaklaştıkça artar.',
    up: 'Sıkı sürü, az stray.',
    down: 'Dağınık sürü, yay genişler.'
  },
  sepR: {
    title: 'Ayrılma mesafesi',
    what: 'İki beast bu mesafeden yakınsa birbirini iter.',
    up: 'Sürü daha seyrek ve geniş; goblin yayı da büyür.',
    down: 'Beastler iç içe durabilir.'
  },
  sepK: {
    title: 'Ayrılma gücü',
    what: 'Yakın beastlerin birbirini itme sertliği.',
    up: 'Sert, sıçramalı ayrılma.',
    down: 'Üst üste binmeye daha yatkın.'
  },
  pushR: {
    title: 'Goblin itme menzili',
    what: 'Bir goblin yalnızca bu mesafedeki beastleri iter; itme yaklaştıkça güçlenir.',
    up: 'Uzaktan da sürebilir; birçok goblin aynı beasti iter, sürü daha canlı olur.',
    down: 'Goblinler dibine girmedikçe sürü yürümez.',
    note: '"Sürüye mesafe" değerinden büyük kalmalı.'
  },
  pushForce: {
    title: 'Goblin itme kuvveti',
    what: 'Tek bir goblinin dibindeki beaste verdiği ivme. Ayrıca emrin baskı değeriyle ve "İtme gücü" ile çarpılır.',
    up: 'Güçlü sürme, daha sert savrulma.',
    down: 'Ağır, zor yürüyen sürü.'
  },
  pushback: {
    title: 'Pushback',
    what: 'İtilen beast dışa, sürü merkezinden uzağa doğru da bastırır; sürü alanı genişler ve goblinlere karşı direnç hissi verir. Savaşta bunun geriye doğru olan kısmı atılır, sürü geri kaymaz.',
    up: 'Şişkin, goblinleri zorlayan sürü; stray artar.',
    down: '0 = sürü itildikçe genişlemez, sıkı kalır.'
  },
  jitter: {
    title: 'Titreşim',
    what: 'Baskı altındaki beastlere uygulanan rastgele kıpırdanma ("Panik" ile çarpılır).',
    up: 'Canlı ama kaotik.',
    down: '0 = düzgün, mekanik hareket.'
  },

  // --- march ---
  arriveR: {
    title: 'Varış yarıçapı',
    what: 'Sürü merkezi hedefe bu kadar yaklaşınca yürüyüş biter, sürü son yöne döner.',
    up: 'Hedefin biraz gerisinde "vardım" der.',
    down: 'Tam noktaya oturmaya çalışır; çok küçükse hedef çevresinde oyalanabilir.',
    note: 'Saldırı emrinde kullanılmaz; sürü düşmana doğru itmeyi sürdürür.'
  },
  slowR: {
    title: 'Yavaşlama yarıçapı',
    what: 'Hedefe bu mesafeden itibaren goblin baskısı uzaklıkla orantılı azalır (en az 0,25).',
    up: 'Erkenden frenler, yumuşak varış, kısa yürüyüşler yavaş.',
    down: 'Son ana kadar tam baskı; hedefi aşma riski.'
  },

  // --- combat ---
  engageR: {
    title: 'Savaş algı yarıçapı',
    what: 'Sürü merkezine bu kadar yakın düşman varsa sürü "savaşta" sayılır. Düşmana dönme, savaş baskısı, korku ve goblinin karşılık vermesi bu listeye bakar.',
    up: 'Uzaktaki düşmana erken tepki.',
    down: 'Ancak dibine gelince savaş moduna geçer.'
  },
  pushMin: {
    title: 'Savaşta min baskı',
    what: 'Savaşta goblin baskısının alt sınırı (0-1). Yalnızca "Savaşta baskı sürsün" açıkken.',
    up: 'Savaşta sürü daha agresif itilir.',
    down: 'Savaşta daha sakin.'
  },
  handlerTargetPenalty: {
    title: 'Goblin hedef cezası',
    what: 'Düşman hedef puanlarken goblinin uzaklığının karesi bu sayıyla çarpılır. 4 = goblin 2 kat uzakmış gibi, 9 = 3 kat, 16 = 4 kat.',
    up: 'Düşman beastleri çok daha fazla tercih eder.',
    down: '1 = hiç tercih yok.',
    note: 'Yalnızca "Düşman önce beaste vurur" açıkken ve birliğin sürüsü varken.'
  },
  fearK: {
    title: 'Korku çarpanı',
    what: 'Toplam korku kuvvetinin genel çarpanı.',
    up: 'Kontrol zayıfken sürü daha sert geri çekilir.',
    down: '0 = korku yok.'
  },
  fearR: {
    title: 'Korku menzili',
    what: 'Bir beast bu mesafedeki düşmanlardan korkar.',
    up: 'Uzaktan huzursuzlanır.',
    down: 'Sadece temas mesafesinde.'
  },
  fearF: {
    title: 'Korku kuvveti',
    what: 'Tek bir düşmanın dibindeyken verdiği kaçma ivmesi; uzaklaştıkça azalır, düşmanlar toplanır.',
    up: 'Her düşman daha korkutucu.',
    down: 'Korku zayıf.'
  },
  fearMax: {
    title: 'Korku tavanı',
    what: 'Düşmanlardan gelen ham korku toplamının sınırı. Çarpanlar (korku çarpanı, şok, kontrolsüzlük) bundan SONRA uygulanır.',
    up: 'Kalabalık düşman daha çok korkutur.',
    down: 'Kalabalığın etkisi sınırlanır.'
  },
  fearBreak: {
    title: 'Dövüşten kopma eşiği',
    what: 'Dövüşen beast normalde olduğu yerde kalıp savaşır. Korkusu bu değeri aşarsa dövüşü bırakıp çekilir. (Yürüme emri rakibinden uzağa gidiyorsa da kopar.)',
    up: 'Beastler dövüşte daha inatçı.',
    down: 'En küçük korkuda kopar.'
  },
  ctrlNone: {
    title: 'Kontrol yok eşiği',
    what: 'Beast başına goblin sayısı bu değer veya altındaysa kontrol sıfırdır: korku tam güçte.',
    up: 'Kayıplarda sürü daha erken kontrolden çıkar.',
    down: 'Az goblinle de bir miktar kontrol kalır.'
  },
  ctrlFull: {
    title: 'Tam kontrol eşiği',
    what: 'Beast başına goblin sayısı bu değer veya üstündeyse kontrol tamdır: korku sıfır. İki eşik arasında doğrusal geçiş olur.',
    up: 'Daha çok goblin gerekir; korku erken başlar.',
    down: 'Az goblin yeter.',
    note: '"Kontrol yok" eşiğinden büyük olmalı. Anlık kontrol soldaki panelde.'
  },
  looseBoost: {
    title: 'Kontrolsüz korku artışı',
    what: 'Kontrol azaldıkça korkuya ek çarpan: korku x kontrolsüzlük x (1 + kontrolsüzlük x bu değer).',
    up: 'Kontrol tamamen kaybolunca sürü çok sert kaçar.',
    down: '0 = yalnızca doğrusal artış.'
  },
  shockAdd: {
    title: 'Ölüm şoku',
    what: 'Her goblin ölümünde şoka eklenen miktar.',
    up: 'Kayıplar sürüyü daha çok sarsar.',
    down: '0 = şok yok.'
  },
  shockDecay: {
    title: 'Şok sönmesi',
    what: 'Şokun saniyede azaldığı miktar (oyun saniyesi). 0,15 = 1 puanlık şok yaklaşık 7 saniyede biter.',
    up: 'Çabuk sakinleşir.',
    down: 'Şok birikir; 0 = hiç sönmez.'
  },
  shockFear: {
    title: 'Şokun korkuya etkisi',
    what: 'Korku (1 + şok x bu değer) ile çarpılır.',
    up: 'Kayıp sonrası korku daha çok büyür.',
    down: '0 = şok korkuyu etkilemez.'
  },

  // --- strays ---
  strayMargin: {
    title: 'Hat dışı payı',
    what: 'Beast goblin hattının bu kadar dışına geçince stray sayacı işlemeye başlar. İki goblin arası 1 radyandan genişse (ör. ön açıklık) orada hat yoktur.',
    up: 'Daha toleranslı, az stray.',
    down: 'Hattı azıcık aşan bile kopar.'
  },
  strayTime: {
    title: 'Dışarıda kalma süresi',
    what: 'Beastin kopması için hat dışında kalıp dışa gitmeye devam etmesi gereken süre (sim saniyesi).',
    up: 'Goblinlere geri çevirmek için daha çok zaman; az stray.',
    down: 'Anında kopar.'
  },
  strayOutward: {
    title: 'Dışa min hız',
    what: 'Beast yalnızca dışa doğru bu hızdan hızlı gidiyorsa kopar. Hat dışında duran beast stray olmaz.',
    up: 'Sadece fırlayanlar kopar.',
    down: 'Yavaşça sızan da kopar.'
  },
  strayRunDist: {
    title: 'Stray koşu mesafesi',
    what: 'Kopan beast bu kadar metre koşar, sonra yürümeye geçer. Goblin ancak o zaman yakalayabilir.',
    up: 'Daha uzağa kaçar.',
    down: '0 = hemen yürür.'
  },
  boltPerShock: {
    title: 'Şokta kaçma şansı',
    what: 'Her şok puanı için bir beastin saniyede sürüden fırlama şansı. Şok goblin ölümlerinden gelir.',
    up: 'Stres altında çok daha fazla beast kaçar.',
    down: '0 = şok kaçırmaz.'
  },

  // --- top controls ---
  pause: { title: 'Durdur / Devam', what: 'Simülasyonu dondurur. Dururken emir verebilir, düşman koyabilir, sürgü oynatabilirsin. Kısayol: boşluk.' },
  step: { title: '1 tick', what: 'Simülasyonu tek adım ilerletir ve durdurur. Bir davranışın tam ne zaman bozulduğunu görmek için.' },
  reset: { title: 'Sıfırla', what: 'Savaşı baştan kurar: chargob birliği, seçili senaryonun düşmanları, kayıp sayaçları. Ayar sürgüleri KORUNUR. Kısayol: R.' },
  speed: { title: 'Oynatma hızı', what: 'Sadece izleme hızı. Davranışı ve sonuçları değiştirmez.' },
  handlers: { title: 'Goblin sayısı', what: 'Birliğin goblin (handler) sayısı; beast sayısı bundan hesaplanır (3 goblinde 1 beast). Değiştirince savaş sıfırlanır.', note: 'Oyundaki normal birlik 36 goblin. Az goblinli durumu (korku, kontrol kaybı) denemek için savaş sırasında ölmelerini izle; sayı burada azalınca beast de azalır.' },
  follow: { title: 'Kamera takip', what: 'Kamera sürü merkezini izler. Haritayı sürükleyince kapanır.' },
  autoCharge: { title: 'Kendiliğinden charge', what: 'Açıkken oyundaki gibi hasar alan beast arada hattı yarıp charge edebilir. Sürü ayarını sade görmek için kapalı gelir.', note: 'Hiç goblin kalmayınca beastlerin başıboş saldırması bu kutudan bağımsız çalışır. Kızdırıp saldırtma burada yok ama oyunda duruyor.' },
  preset: { title: 'Senaryo', what: 'Hazır düşman dizilimi. Seçince savaş sıfırlanır. Düşmanlar oyundaki gerçek statlar ve normal birim sayılarıyla gelir.' },
  enemyMode: { title: 'Düşman davranışı', what: 'Saldır: boştaki her düşman birliği chargoba saldırı emri alır. Bekle: emirleri iptal edilir, yine de yakına geleni döverler. Oyun AI\'ı: gerçek savaş yapay zekası yönetir (kanat alma, bekleme, geri çekilme dahil).' },
  enemyType: { title: 'Shift + sol tık birimi', what: 'Haritada Shift + sol tıkla konacak düşman birliği. Sayı, birimin oyundaki normal boyutudur.' },
  resetTuning: { title: 'Ayarları sıfırla', what: 'Tüm sürgü ve anahtarları ChargobHerdConfig.js dosyasındaki değerlere döndürür. Savaşı sıfırlamaz.' },
  copy: { title: 'Değişenleri kopyala', what: 'Dosyadakinden farklı değerleri panoya kopyalar. ChargobHerdConfig.js içine yapıştırırsan oyun da böyle davranır.', note: 'Ayarlar bu tarayıcıda saklanır; kopyalamadan oyuna geçmez.' },
  export: { title: 'Değişen değerler', what: 'Dosyadakinden farklı olan ayarların listesi, eski değerleriyle.' },
  legend: {
    title: 'Ekranda ne ne',
    what: 'Pembe daire: goblin. Kırmızı çerçeveli goblin: en öndeki beastten de önde. Mavi çerçeveli goblin: stray getiriyor. Kahverengi oval: beast (açık renk nokta başı). Turuncu: stray. Kırmızı oval: charge. Beyaz çerçeve: dövüşte. Sarı nokta ve çizgi: sürü merkezi ve yönü. Sarı soluk çizgiler: ön açıklık. Kesikli beyaz: goblin yayı. Yeşil çember: hedef. Çarpı: ölü.',
    note: 'Sol üst panel: önde = goblinlerin sürü merkezi / en öndeki beastin ilerisinde olanları. baskı = goblinlerin itme düzeyi (0-1). yay gecikmesi = goblinlerin slotlarından ortalama açı farkı. kontrol = 1 tam, 0 yok. şok = goblin kayıplarının biriken sarsıntısı.'
  }
};

// Distances are in prototype px (1 px = 0.2 m).
export const DISTANCE_KEYS = new Set([
  'keepOff', 'keepSoft', 'fetchReach', 'fetchEnemyR', 'loneRange', 'moveOffset', 'ringMargin', 'detourExtra', 'backR', 'sepR', 'pushR', 'arriveR', 'slowR',
  'engageR', 'fearR', 'strayMargin'
]);

let box = null;

function section(label, text, className) {
  if (!text) return;
  const p = document.createElement('p');
  p.className = className;
  const b = document.createElement('b');
  b.textContent = label;
  p.append(b, text);
  box.append(p);
}

function show(anchor, entry, footer) {
  if (!box) {
    box = document.createElement('div');
    box.id = 'tip';
    document.body.append(box);
  }
  box.replaceChildren();
  const h = document.createElement('h4');
  h.textContent = entry.title;
  box.append(h);
  section('', entry.what, '');
  section('▲ Artırınca: ', entry.up, 'up');
  section(entry.up ? '▼ Azaltınca: ' : '▼ Kapalıyken: ', entry.down, 'down');
  section('! ', entry.note, 'note');
  if (footer) section('', footer(), 'foot');
  box.style.display = 'block';
  const r = anchor.getBoundingClientRect();
  const side = anchor.closest('aside').getBoundingClientRect();
  box.style.right = `${innerWidth - side.left + 8}px`;
  box.style.top = `${Math.max(8, Math.min(r.top - 8, innerHeight - box.offsetHeight - 8))}px`;
}

// Shows `entry` beside the panel while the pointer or focus is on `anchor`.
// footer() is re-read while a slider moves.
export function attachTip(anchor, entry, footer) {
  const open = () => show(anchor, entry, footer);
  const close = () => { if (box) box.style.display = 'none'; };
  anchor.addEventListener('mouseenter', open);
  anchor.addEventListener('mouseleave', close);
  anchor.addEventListener('focusin', open);
  anchor.addEventListener('focusout', close);
  anchor.addEventListener('input', open);
}
