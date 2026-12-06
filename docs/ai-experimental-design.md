# Experimental AI: uygulanabilir tasarım

Girdi: `docs/ai-improvement-suggestions.md` (öneriler), `docs/ai-arena-results.md` (ölçüm).
Bu belge onların yerini almıyor. Ölçülen sonuçlardan sonra **ne yapılacağını, hangi sırayla ve
nasıl ölçüleceğini** yazıyor. Kodda yer, fonksiyon ve sayılar `src/ai/` okunarak yazıldı.
"Hipotez" diye işaretlenen yerler denenmeden doğru kabul edilmemeli.

Hedef: best'i yenmek değil, oyuncuya karşı daha iyi oynamak. Yani farklı kompozisyonlarda tutarlı
sonuç, daha az kayıpla kazanmak ve düz saldırı, kenara yığılma, sadece okçu, kanat dolanma
hamlelerine makul tepki vermek.

---

## 0. Önceki denemeden çıkan dersler

Önce kodu okurken bulunanlar, çünkü sonraki her işin tasarımını bunlar belirliyor.

1. **Yoğunlaşma hattı söküyor.** `TeamAI._assignWeakPointBias` hat birimlerinin %40–50'sini
   (`winPlannerConcentrationFraction` 0.5) objective'e yönlendiriyor. Kabul edilen sapma oranı
   `winPlannerMaxDetourRatio` 2.5 × posture 1.35 × aggr 1.2 ≈ 4. Bu birimler kendi cephelerini
   bırakıyor, cephede boşluk açılıyor, birimler objective'e farklı zamanlarda varıyor. Sonuç
   parça parça temas. Aggr'ı açmak bunu büyüttü, ölçüm de zararlı çıktı. **Ders: hattın
   cephesini değiştiren her davranış önce boşluk ve temas senkronu ölçüsüyle denetlenmeli.**
2. **Kanat refleksi doğru yeri işaret ediyor ama yanlış emir veriyor.** `_flankThreatReflex` en
   yakın yedeği `_deployedReserveIds`'e ekliyor ve bırakıyor. Deploy edilen yedek ondan sonra
   sıradan bir hat birimi (`LineBehavior`) gibi en yakın düşmana veya objective'e yürüyor,
   tehdit edilen kanada gitmiyor. +0.108'den −0.066'ya salınımın bir kısmı gürültü, bir kısmı
   bu olabilir (hipotez). **Ders: her tepki somut bir hedef noktası ve bitiş koşulu taşımalı.**
3. **Hat senkronu kodda yok, yalnızca zayıf bir ileri sınırı var.**
   - `LineBehavior.decide` en yakın düşmana 8 m'den (`lineCohesionApproachDist`) uzaktayken
     ortak slota yürüyor. Bu karar **birim başına** veriliyor: öndeki birim 8 m'ye girince hedef
     kovalamaya geçiyor, yanındakiler hâlâ slota yürüyor.
   - `LineAlarmDetector` herhangi bir düşman piyade 5 m'ye girdiğinde **bütün hattı**
     `LineAssault`'a geçiriyor. `LineAssault` ise cepheyi, slotu ve ileri sınırı bilerek yok
     sayıyor, üstüne `lineAssaultEngagedPreference` 0.7 ile zaten dövüşen düşmana yığılıyor.
     İlk temas anında hat bölge bölge yığına dönüşüyor.
   - İleri sınır (`_applyForwardCap`) komşu medyanı + 2×`lineUnitSpacing` = **8 m** pay veriyor.
     `BattleLineFormation._assignNeighbors` iki komşuda `floor(2/2)=1` indeksini, yani **öndeki**
     komşuyu "medyan" diye alıyor. Sınır hep en gevşek komşuya göre hesaplanıyor, zincir
     uzayabiliyor. `AIConfig.lineCohesionForwardCapMult` tanımlı ama kullanılmıyor (2 sabit
     yazılmış).
   - `getLineAxis` takım ortalamasını tüm birimlerden alıyor, süvari ve okçular dahil. Süvari
     hep sağ kanatta (`_assignFlankRole`: `side = 1`). Hat ekseni bu yüzden süvari tarafına
     yatıyor (hipotez: birkaç derece; ölçülmeli).
4. **Arena tek başına karar veremiyor**, ayrıntısı bölüm 6'da. Mavi tarafın hep kazanması büyük
   ihtimalle sim'deki sıralamadan: `CombatResolutionSystem.update` `allSoldiers`'ı dizi
   sırasıyla dönüyor ve `if (!attacker.isAlive()) continue` ile aynı tikte önce ölen asker
   vuramıyor. Arena senaryoları maviyi önce kuruyor (`build()` → `[...blue, ...red]`). Mavi her
   tikte "ilk vuruş" alıyor. Ayna maç ortalamayı iptal ediyor ama varyansı büyütüyor.
   (Doğrulama testi İş M1'de.)
5. **Seed çalışmıyor** (`src/sim/Rng.js` TODO). Ona dayanan hiçbir şey yok. Tasarım tamamen
   seed'siz, çok maçlı ve eşleştirilmiş (paired) ölçüme göre kuruldu.

---

## 1. Genel kurallar (her iş için geçerli)

- `AITierConfig.best_possible`'a ve onun okuduğu yollara dokunulmaz. Her yeni davranış
  `AITierConfig.experimental` içinde bir bayrak. Bayrak yoksa (`undefined`) kod best ile **bayt
  bayt aynı** yolu izler. Her işin kabul testi: bayrak kapalı experimental ile best'in ayna maçı
  (iş M2), ayrıca bayrağın okunduğu yerde `if (this.tierCfg.X)` dışında yan etki olmaması.
- **Experimental'ın tabanı sıfırlanır:** `enabledPlans`, `normalizeSelectScores` ve
  `flankThreatReflex` hiçbiri güvenilir kazanç göstermedi. Yeni işler bunların üstüne değil, best'in
  birebir kopyası üstüne eklenir. Eski bayraklar silinmez, kapatılır (yeniden denenebilsin).
- Ablation için dosya değiştirmeden geçici tier: arena çalışırken
  `AITierConfig['exp_L2'] = { ...AITierConfig.experimental, lineSync: true }` gibi çalışma
  zamanında eklenir. `getTierConfig` isimle okuduğu için ek kod gerekmez.
- `src/sim/` içine render ya da DOM girmez. Yeni AI durumu `src/ai/` içinde kalır. Sim'e
  dokunan tek öneri (M1'deki taraf yanlılığı düzeltmesi) kullanıcı kararına bırakıldı.
- Asker düzeyindeki komşu sorguları `SpatialGrid` üzerinden gider. AI şu an grid'e erişmiyor
  (`BattleAssessment.localCounts` tüm askerleri dönüyor). Gerektiğinde
  `BattleSimulation` → `battleAI.setSpatialGrid(this.spatialGrid)` eklenir (`setTerrain` ile
  aynı kalıp). AI tikte grid bir tik eski, bu karar için yeterli. Birim düzeyindeki döngüler
  (takım başına 6–12 birim) olduğu gibi kalabilir.
- Chargob'lar ölçüm senaryolarına girmez. Yeni kod chargob ve hound birimlerini
  (`unit._herd`, hound sahibi birimler) hat hesaplarından dışlar. Onları zaten
  `ChargobDirector` / `HoundDirector` yönetiyor.
- Her yeni durum (state) `TeamAI` örneğinde tutulur, modül düzeyinde tutulmaz.
  `UnitBehaviorRegistry` davranışları tekil (singleton) ve iki takım arasında paylaşılıyor,
  takıma özel durum oraya konmaz.

---

## 2. Sıra ve gerekçe

| # | İş | Neden bu sırada |
|---|---|---|
| M1 | Arena düzeltmeleri: taraf yanlılığı, 4 yönlü ayna, güven aralığı | Bunsuz hiçbir sonuç ayırt edilemez. ±0.1 gürültüde 0.05'lik bir kazanç görünmez. |
| M2 | Süreç ölçüleri + oyuncu botları + yeni senaryolar | Hat işlerinin etkisi kazanma oranından çok önce temas yayılımında görünür. Botlar "oyuncuya karşı" ölçütünü sayıya çevirir. |
| L1 | Hat çerçevesi düzeltmeleri (eksen, ileri sınır) | Ucuz, L2'nin kullandığı ekseni ve sınırı düzeltir. Tek başına küçük etki beklenir. |
| L2 | Senkron temas (LineSync) | En görünür zayıflık. L3 ve T2 temasın düzgün olduğu varsayımına dayanıyor. |
| L3 | Temasta cephe tutma ve taşan uç | L2 düzgün temas sağlar, L3 temastan sonra hattın yığılmasını önler. |
| L4 | Boşluk nöbeti (yedek tetikleyici) | L3 sonrası açılan boşlukları kapatır. Yedeği ilk kez doğru yere götürür. |
| A1 | Okçu–hat zamanlaması | L2'nin "temas anı" bilgisini kullanır. |
| T1 | ThreatMap v2 (kanat ve arka tehdidi) | L2–L4 hattı sabitleyince "kanat neresi" sorusu anlam kazanır. |
| T2 | Tehdide cevap merdiveni | T1'in çıktısını somut emre çevirir. Eski refleksin eksik yarısı. |
| T3 | Kendi kuşatmamız (taşan uç ve süvari) | L3'teki taşan birimler ve T1 ekseni üzerine kurulur. |
| R1 | Roller: kanat ucu, yedek tarafı, süvari tarafı | Yalnızca konuşlanma anında değişir. T1'in tehdit tarafı bilgisini kullanır. |
| D1 | Deployment şablonları | Arena'nın konuşlanmayı çalıştırması gerekiyor (M2'de eklenir). Rollerin uzantısı. |

Hat işleri tehdit işlerinden önce geliyor, çünkü tehdide cevap (yedek kaydırmak, uç birimi
döndürmek) sağlam bir hat varsayıyor. Bozuk hatta kanat korumak delik bir kovaya su taşımak gibi.
Roller ve deployment en sonda, çünkü arenada etkileri düşük ve konuşlanma desteği gerektiriyor.

---

## 3. Ölçüm işleri (M1, M2)

### M1. Arena düzeltmeleri

**Dosyalar:** `src/headless/AiArena.js`, `src/headless/scenarios/aiArenaExperimental.js`.

1. **Taraf yanlılığını doğrula.** Aynı ayna senaryoyu `build()` sırası ters çevrilmiş halde
   koştur (`[...red, ...blue]`), iki tier de `best_possible` olsun. Kazanan dizide önce gelen
   takımsa (renk değil) neden dizi sırasıdır. 32 maç yeterli: şu an "hep mavi" çok büyük bir
   etki.
2. **Arenada 4 yönlü ayna:** aday {mavi, kırmızı} × kurulum sırası {önce, sonra}. Senaryo
   `build(order)` parametresi alır. Bu yalnızca headless, sim'e dokunmuyor. Bir "set" 4
   maçtır, sonuçlar set içinde ortalanır.
3. **Sim düzeltmesi (kullanıcı kararı, bu tasarımın parçası değil):**
   `CombatResolutionSystem.update` döngüsünün başlangıç indeksi her tik dönebilir ya da
   tikin hasarı toplanıp sonda uygulanabilir. Bu bütün oyunu değiştirir, `balanceVersion`
   artışı gerekebilir. Arena (2) ile bu olmadan da adil olur.
4. **Rapor:** `runSuite` her senaryo için ortalama margin, standart sapma ve %95 güven
   aralığı (`1.96·sd/√n`) döndürür. Kazanma oranı ikincil kalır (beraberlikler bilgiyi
   eziyor). Eşleştirilmiş fark için: aynı senaryo ve aynı konumda aday ile best'i aynı **bota**
   karşı oynat, farkı ölç (bkz. M2).

### M2. Süreç ölçüleri, oyuncu botları, senaryolar

**Yeni dosyalar:** `src/headless/ArenaMetrics.js` (yalnızca okur, `onTick` içinden çağrılır),
`src/headless/PlayerBots.js`, `src/headless/scenarios/aiArenaBots.js`. `index.js`'e kayıt
yapılır (numaralar otomatik).

**Ölçütler** (her maç, adayın tarafından):

| Ölçüt | Tanım | Neden |
|---|---|---|
| `margin` | Mevcut: (kendi − düşman) / toplam, ayakta ve kaçmayan asker | Sonuç |
| `lossRatio` | kendi ölü / düşman ölü (0 bölmede düşman ölü + 1) | "Daha az kayıpla kazanmak" |
| `ownLossFrac` | kendi ölü / başlangıç | Kazanılan maçlarda ayrıca raporlanır |
| `contactSpreadSec` | İlk ön hat biriminin melee'ye girdiği an ile son ön hat biriminin girdiği an arası (saniye). Melee: canlı askerlerin ≥%20'si `isInMelee()` | L2'nin doğrudan ölçüsü, düşük gürültü |
| `gapMax` | Temastan sonraki ilk 20 sn, ön hat birimlerinin yanal sırasında komşu kenarlar arası en büyük boşluk (m), her 15 tikte örneklenir | L3/L4 ölçüsü |
| `flankHits` | Bir birimin yanından ya da arkasından (hat eksenine göre >75°) temasa giren düşman birimi sayısı | T1/T2 ölçüsü |
| `timeToDecision` | Maç sonu tiki | Uzun maç = pasiflik işareti |
| `drawRate` | Zaman aşımı + margin < 0.25 | Pasifliği yakalamak için |

`gapMax` ve `contactSpreadSec` yalnızca birim merkezleri ve `isInMelee()` ile hesaplanır.
Asker düzeyinde komşu sorgusu gerekmez.

**Oyuncu botları.** Bot takımı `aiTeams` içinde olmaz. Senaryonun `onTick` kancası her 15 tikte
bir (insan tepki süresi ~1 sn) `issueMoveOrder` / `issueAttackOrder` ile emir verir. HeadlessRunner
`onTick`'e `sim` veriyor, ek bir kanca gerekmiyor. Botlar bilerek basit ve deterministik
yazılır (tek rastgelelik sim'den gelir):

| Bot | Davranış | Ne ölçülür |
|---|---|---|
| `straightAttack` | Her birim karşısındaki en yakın düşmana attack order, süvari dahil, hiç bekleme yok | Karşılama: hat temas anında bütün mü, süvari mızrağa çarpıyor mu |
| `edgeStack` | Bütün piyade bir kanatta 2 sıra derin yığılır, sonra o kanattan ilerler. Süvari yığının dışında | Yığılan kanadın karşılanması, öbür kanattaki boşta birimlerin kullanılması |
| `archersOnly` | Yalnızca okçu birimleri: menzil sınırında durup atar, düşman 0.6×menzile girince geri çekilir (kite) | AI'ın okçu baskısında pasif kalmaması, kovalarken hattın dağılmaması |
| `flankRide` | Piyade düz ilerleyip tutar. Süvari geniş yay çizip (hattın 25 m dışından) arkaya döner, sonra arka birime şarj eder | Kanat ve arka tehdidinin erken görülmesi |
| `holdDefence` | Bot savunmada bekler, sadece menzile gireni vurur | AI'ın saldırırken senkron temas kurması |

Her bot iki ordu tarifiyle oynar: (a) karışık (3 mızrak, 1 kılıç, 2 okçu, 2 süvari), (b) bota
özel (archersOnly için 4 okçu + 1 mızrak). AI tarafı her zaman aynı karışık ordu.

**Yeni AI'a karşı AI senaryoları** (simetrik olmayan, ikisi de iki tarafta oynanır):
`infantryVsCavalry` (5 mızrak / 2 mızrak + 4 süvari), `wideVsNarrow` (7 dar birim / 4 birim),
`swordsVsSpears`, `skeletonMix` (undead, `isUndead` seçeneği). Hepsi düz zemin. Bir tane de
nehir geçitli (`setTerrain`, `CrossingAdvance` ile çakışmayı görmek için). Chargob yok.

**Deployment için:** `HeadlessRunner`'a `beforeStart(sim)` kancası (tek satır, `build`'dan sonra,
ilk `sim.tick()`'ten önce). D1 senaryoları burada `new DeploymentPhase(sim, { aiDirector })`
kurup `startBattle()` çağırır. `DeploymentPhase` DOM import etmiyor (okundu). D1'e kadar
gerekmez.

### Kaç maç yeterli

Sonuç belgesi 16 maçlık ortalamanın gürültüsünü ±0.1 diye veriyor ve kanat refleksi iki koşu
arasında 0.17 oynadı. Bu, 16 maçlık ortalamanın standart hatasının ~0.1 olduğuna uyuyor, yani
maç başına margin standart sapması **σ ≈ 0.1·√16 = 0.4** (temkinli tahmin). Hesaplar bu
değerle yapıldı. Gerçek σ M1 raporundan okunup tablo güncellenmeli.

- **Aday vs best, doğrudan (tek örneklem, ortalama ≠ 0):** %95 güven ve %80 güçle
  `n ≈ 7.85·σ²/δ²`.
  - δ = 0.20 → **32 maç** (8 set)
  - δ = 0.15 → **56 maç** (14 set)
  - δ = 0.10 → **125 maç** (32 set)
- **Aday ve best ayrı ayrı aynı bota karşı (iki örneklem):** iki katı:
  δ = 0.15 → kol başına ~112, δ = 0.10 → kol başına ~250. Botlu ölçüm pahalı, bu yüzden
  botlar kazanma oranı için değil **davranış ölçütleri** için kullanılır (aşağıda).
- **Kazanma oranı:** %50'den %60'ı ayırmak ~200 maç ister. Karar ölçütü olarak kullanılmaz.
- **Süreç ölçütleri** (contactSpreadSec, gapMax, flankHits) çok daha az gürültülü olmalı
  (hipotez). M2'den sonra 16 maçlık iki koşudan σ ölçülür. Beklenti: 16–24 maç yeter.

**Karar kuralı (her iş için önceden yazılı):**

1. **Davranış kapısı**, 16 maç bota karşı: işin hedef ölçütü best'e göre beklenen yönde ve
   güven aralığı sıfırı geçmiyor. Geçmezse iş ayarlanır ya da bırakılır, sonuç maçına geçilmez.
2. **Zarar kapısı**, 32 maç (8 set) aday vs best: ortalama margin > −0.05 ve hiçbir senaryoda
   < −0.15. Bu "en az best kadar" demek, ucuz bir eleme.
3. **Kabul**, 128 maç (32 set) aday vs best + her bota karşı 24 maç: margin güven aralığının alt
   sınırı > −0.03, `lossRatio` ortalaması best'inkinden kötü değil, en az bir bot ölçütünde
   anlamlı iyileşme.
4. Sonuçlar sırasıyla `docs/ai-arena-results.md`'ye eklenir. Ara sonuçlara bakıp koşuyu erken
   durdurmak yasak (1. ve 2. kapı tam da bunun yerine var).

Bir oyun süresi M1'de ölçülmeli. 128 maç uzun sürerse kabul adımı gece koşusuna kalır.

---

## 4. Hat işleri

### L1. Hat çerçevesi düzeltmeleri

**Bayraklar:** `lineAxisFromLineUnits`, `lineForwardCapMode: 'laggard'`,
`lineForwardCapMult` (sayı).

**Değişecek yerler:**
- `BattleLineFormation.getLineAxis(teamUnits, enemyUnits, opts)`: `opts.lineUnitsOnly`
  verilirse iki takımın ortalaması yalnızca piyade hat birimlerinden (cav ve ranged değil,
  `isDefeated` değil) alınır. Hiç piyade yoksa eski davranışa düşer. `BattleLineFormation`
  stateless ve her `TeamAI` kendi örneğini kullanıyor, seçenek `computeContexts`'e de geçer.
  `TeamAI` içinde `getLineAxis` dört yerde çağrılıyor (`_qualifyingEnvelopmentCandidates`,
  `_decide` cav grupları, `_assignWeakPointBias`, `computeContexts`), dördü de aynı seçeneği
  alır, yoksa eksenler birbirini tutmaz.
- `BattleLineFormation._assignNeighbors`: `'laggard'` modunda komşulardan **geride olanın**
  ileri konumu alınır (`Math.min`). Uç birimlerde tek komşu olduğundan değişmez.
- `LineBehavior._applyForwardCap`: sabit `2 *` yerine
  `tierCfg.lineForwardCapMult ?? 2`. Önerilen deneme değeri 0.75 (≈3 m). `worldCtx.tierCfg`
  zaten var, imzaya `worldCtx` eklenir.

**Sinyal:** birim merkezleri, sınıflar. **Yeni durum:** yok.

**Çakışma:** eksen değişince `EnemyLineAnalysis` dilimleri ve envelopment açı testi de
değişir, istenen bu ama yan etki olarak ölçülmeli. `CavalryGroup` eksen kullanıyor.
Süvari slotları (`_assignFlankRole`) hat yarı-genişliğine göre, eksen dönerse süvari slotu da
döner.

**Başarısızlık tahmini:** sıkı sınır (0.75) önde engel ya da su olan birimi bekletirken
arkadakiler de onu bekler ve hat hiç ilerlemez. Bu "takılan birim bütün hattı durdurur"
durumudur (L2'de de var). Defans stance'ta sınır uygulanmıyor, risk yalnızca offence'ta.
Eksen yalnız piyadeden alınınca **yalnızca süvari ya da yalnızca okçu** ordularında eski
davranışa düşülür, `archersOnly` botuna karşı fark olmaz.

**Ölçüm:** davranış kapısı `contactSpreadSec` (küçük iyileşme beklenir) ve "yaklaşma süresi"
(ilk temasa kadar geçen tik; büyük artış = takılma).

### L2. Senkron temas (LineSync)

Hattın tek tek değil birlikte çarpması. Bu belgenin ana işi.

**Bayraklar:** `lineSync` (bool). Sayılar `AIConfig.lineSync` altında, sadece experimental
okur:

```js
lineSync: {
  dressDist: 11,          // düşman ön hattına bu mesafede (m) hizalan
  dressToleranceM: 1.2,   // ileri eksende en önde ile en geride arası izin
  dressTimeoutTicks: 75,  // 5 sn: hizalanma bu sürede olmazsa yine de ilerle
  laggardDropM: 6,        // bundan fazla geride kalan birim senkrondan çıkar (su, engel)
  receiveClosingSpeed: 0.6, // düşman hattı bize bu hızdan (m/s) hızlı yaklaşıyorsa: karşıla
  maxDressesPerApproach: 1
}
```

**Yeni dosya:** `src/ai/LineSync.js`. `LineAlarmDetector` gibi küçük ve durum tutan bir sınıf,
`TeamAI` örneği başına bir tane.

**Durum:**
```
phase: 'approach' | 'dress' | 'advance' | 'receive' | 'contact'
phaseSinceTick, dressCount
enemyFrontPrev: { forward, tick }   // düşman ön hattının ileri eksendeki konumu (hız için)
syncedIds: Set                      // senkrona dahil ön hat birimleri
startDelayTicks: Map<unitId, ticks> // hızlı birimler için gecikme
```

**Sinyaller** (karar döngüsü başına bir kez, `_decide` içinde `lineAlarm.update`'ten hemen
sonra):
- `F_own(u)` = ön hat biriminin merkezinin ileri eksene izdüşümü (`context.forward`).
- `F_enemy` = düşman piyade hat birimlerinin bize en yakın kenarı: izdüşümlerin minimumu.
  Düşman piyadesi yoksa (archersOnly) LineSync **devre dışı** (`phase='contact'`).
- Kapanma hızı: `(enemyFrontPrev.forward − F_enemy) / dt`. Pozitif değer düşmanın bize doğru
  geldiğini gösterir.
- Birim hızı: `FlankerBehavior._effectiveUnitSpeed` ile aynı hesap (`Gait.designSpeed`).
  `behaviorUtils.js`'e `unitWalkSpeed(unit, running)` diye taşınır. FlankerBehavior de onu
  çağırır (davranış aynı kalır).

**Faz geçişleri:**
- `approach`: her birim `LineBehavior`'ın mevcut ortak slot yolunu izler, ama slot ileri eksende
  `F_enemy − dressDist`'te kesilir (ileri gitmez).
  → tüm `syncedIds` birimleri hedefe `slotArrivalRadius` içinde **veya** kapanma hızı
  `receiveClosingSpeed`'i geçerse → `dress` ya da `receive`.
- `dress`: birimler dress çizgisinde durur ve yüzünü döner. Geride kalan yetişir.
  `max(F_own) − min(F_own) ≤ dressToleranceM` olunca ya da `dressTimeoutTicks` dolunca
  → `advance`. `laggardDropM`'den geride kalan birim `syncedIds`'ten çıkar ve normal davranışa
  döner.
- `advance`: her birim için `startDelayTicks = round((d/v_min − d/v_u)·Hz)` (d = dress
  mesafesi, v_min = senkrondaki en yavaş birim). Gecikmesi dolmayan birim yerinde kalır, sonra
  hepsi `LineBehavior`'ın hedef yoluna (forward cap açık) geçer. Koşma kararı değişmez:
  `RunDirector.forMove` herkesi aynı `runStopEnemyDist`'te yürümeye geçiriyor, bu da senkronu
  destekliyor.
  → `lineUnderAttack` açılınca → `contact`.
- `receive`: düşman bize geliyorsa ilerlemek parça parça temas yaratır. Birimler oldukları
  yerde durur, düşman hattına döner (mızrak hazır). Düşman 5 m'ye gelince alarm açılır ve
  → `contact`. Düşman 3 karar döngüsü (`45` tik) boyunca yaklaşmayı keserse → `approach`
  (sahte saldırıya karşı).
- `contact`: LineSync bu yaklaşmada başka bir şey yapmaz. Hat birimlerinin hepsi alarmdan en
  az 6 sn (`lineAlarmHoldTicks`) uzaklaşırsa (düşman kaçtı, yeni yaklaşma) → `approach`,
  `dressCount` sıfırlanmaz. `maxDressesPerApproach` aşılırsa dress atlanır.

**Atlama koşulları (senkron hiç uygulanmaz):** `stance === 'defence'` (zaten bekliyor),
`assessment.posture === 'retreat'`, `rangedUnderFire` ya da `rangedPressureTargets` doluysa
`dress` atlanır (ok altında beklemek kayıp), `CrossingAdvance` bir birimi devraldıysa (su
geçişi) o birim senkrondan çıkar.

**Değişecek yerler:**
- `TeamAI._decide`: `this._lineSync.update(...)` çağrısı ve `worldCtx.lineSync = { phase,
  holdIds, dressForward, synced }`. Yalnızca `tierCfg.lineSync` açıkken.
- `LineBehavior.decide`: cohesion bloğundan **önce** yeni bir dal. `worldCtx.lineSync` var ve
  birim `synced` içindeyse faza göre sırasıyla: `approach` ise slot ileri eksende
  `dressForward`'a kesilir; `dress`/`receive` ise `_holdInPlace` benzeri (yüz `lineFacing`);
  `advance` + gecikme dolmadıysa yerinde dur; aksi halde mevcut akış. Swordsman archer-charge
  dalı (`_pickArcherChargeTarget`) yalnızca `contact`'ta çalışır.
- `TeamAI._assignWeakPointBias`: `lineSync` `contact` değilse boş döner (konsantrasyon dress'i
  bozar). `useConcentrationAggressiveness` zaten kapalı.

**Çakışmalar:**
- `LineAlarmDetector`: bilinçli olarak öncelikli. Alarm, LineSync'i `contact`'a zorlar. Tek
  birim düşmana 5 m girince bütün hat saldırıya geçiyor. Dress çizgisi 11 m olduğu için normal
  akışta alarm `advance` sırasında açılır. Düşman bize koşuyorsa `receive` zaten durdurmuş olur.
- Planlar: `HammerAndAnvilPlan` ve `CombinedArmsPlan` piyadeye `anvil`/`hold` rolü verip
  `LineBehavior`'ı atlıyor. Experimental tabanında planlar kapalı. Açılırlarsa plan rolü olan
  birimler `syncedIds`'e girmez.
- `ReinforcementCoordinator` ve `_archerInterceptOverride` `LineBehavior`'dan önce emir
  veriyor. Bu birimler o döngüde senkrondan düşer (`synced` her döngüde yeniden hesaplanır).
- `rangedOverextended`: defans stance'ta hattı ileri çekiyor, LineSync defansta kapalı.
- Süvari ve okçu etkilenmez.

**Başarısızlık tahmini** (best'ten kötü olabileceği durumlar):
1. **Ok altında hizalanma.** Düşman okçu ağırlıklı, bizim okçu az: `rangedPressureTargets`
   eşiğine ulaşmadan da beklemek kayıp yazdırır. Atlama koşulu var ama eşik geç
   tetiklenebilir. Ölçüm: `archersOnly` botu ve `arenaArchers`. Kötüyse dress yalnızca düşman
   menzilli gücü bizimkinden düşükken yapılır (`_sumRangedPower` zaten var).
2. **Sonsuz yaklaşma.** Düşman geri çekilip duruyor (kite eden piyade, geri çekilen AI): dress
   çizgisi hep kayar. `maxDressesPerApproach` ve `dressTimeoutTicks` bunu kısar. Ölçüm:
   `timeToDecision` ve `drawRate`.
3. **Receive pasifliği.** İki taraf da receive'de karşılıklı bekler (experimental vs
   experimental ya da bekleyen bot). Receive yalnızca *kapanma hızı* pozitifken var, iki taraf
   da duruyorsa ikisi de `approach`'a döner. Ölçüm: `holdDefence` botu ve `drawRate`.
4. **Yavaş birim bütün hattı geciktirir.** İskelet ya da yaralı bir birim varsa `v_min`
   düşer. `laggardDropM` ve gecikmenin 5 sn ile sınırlanması (`startDelayTicks ≤ 75`) bunu
   önler.
5. **Best zaten temas anında yeterince senkronsa** iş nötr çıkar. Bu yüzden davranış kapısı
   önce `contactSpreadSec`'e bakar: best ile fark yoksa iş bırakılır, sonuç maçlarına zaman
   harcanmaz.

**Ölçüm:** `contactSpreadSec` (hedef: best'in yarısı), `lossRatio` ilk 20 sn,
`straightAttack` ve `holdDefence` botları. Zarar kapısı tüm arena senaryolarında.

### L3. Temasta cephe tutma ve taşan uç

**Bayraklar:** `frontageHold` (bool), `overlapWrap` (bool, `frontageHold` olmadan anlamsız).

**Sorun:** alarm açıldığında `LineAssault._pickNearest` her birimi en yakın ve tercihen zaten
dövüşen düşmana gönderiyor (`lineAssaultEngagedPreference` 0.7). İki birim aynı düşmana
yığılınca cephede boşluk açılır ve karşıdaki düşman boşluktan yan vurur.

**Tasarım:** her karar döngüsünde ön hat birimleri ile düşman piyade birimleri arasında
**cephe eşleştirmesi**:
- İki liste de kendi ekseninde yanal konuma göre sıralanır (`right` izdüşümü). Her bizim
  birim için karşısındaki düşman = yanal mesafesi en küçük, henüz 1'den fazla eşleşmemiş düşman.
  Hungarian gerekmez, 6–12 birimde açgözlü eşleştirme yeterli. Eşleşme yapışkan: önceki
  eşleşme hâlâ geçerliyse ve yeni aday `lineTargetSwitchMargin`'den iyi değilse değişmez.
- Düşman birimine en fazla 2 bizim birim eşleşir. 2. eşleşen birimin hedef noktası düşmanın
  merkezi değil, **dış kenarı** (yanal ofset = düşman genişliğinin yarısı + 1 m, bizden yana).
- Eşleşmesi olmayan birim (biz daha genişiz) **taşan uç**tur. `overlapWrap` açıksa en yakın
  uçtaki düşman biriminin yan noktasına yürür (yanal ofset = genişlik/2 + 2 m, ileri ofset =
  0), sonra ona saldırır. Kapalıysa ön hatta kalır ve yedek gibi bekler.

**Değişecek yerler:**
- Yeni `src/ai/FrontageMatcher.js`: saf fonksiyon + `TeamAI`'da tutulan `Map<ownId, enemyId>`
  (yapışkanlık için).
- `TeamAI._decide`: `worldCtx.frontage = { matchOf: Map, overlapIds: Set, wrapPoint: Map }`.
- `LineAssault._pickTarget`: `worldCtx.frontage` varsa yerel tehdit kontrolünden **sonra**,
  `_pickNearest`'ten **önce** eşleşme hedefini döner. Yerel tehdit kuralı değişmez (4 m
  içindeki düşman her zaman önce gelir). Archer-chaser ataması ve ranged-pressure yolu
  eşleşmeden önce gelmeye devam eder (oyuncunun okçusunu kovalamak bilinçli bir istisna).
- `LineAssault.decide`: taşan uç için hedef noktası `wrapPoint`.

**Sinyal:** birim merkezleri, genişlik (`currentWidthUnits`), `isInMelee`, routing oranı.
**Yeni durum:** eşleşme haritası.

**Çakışmalar:** `ReinforcementCoordinator` eşleşmeli birimi başka yere gönderebilir. Öneri:
`frontageHold` açıkken yardımcı havuzu yalnızca taşan uçlar ve deploy edilmiş yedeklerle
sınırlanır (`resolve`'a izinli birim seti parametresi). `_assignRangedPressureChasers` aynı.
WinPlanner objective'i hat atamasını etkilemez (konsantrasyon kapalı).

**Başarısızlık tahmini:**
1. **Yerel üstünlüğü kaybetmek.** Best'in yığılması bazen iyi de çalışıyor olabilir: iki
   birimle bir düşmanı hızla kırmak morale zinciri başlatır (grup rout). Cephe tutmak bunu
   kaybettirebilir. 2. eşleşmeye izin bunu kısmen korur. Ölçüm: ilk rout zamanı (yeni ölçüt:
   `firstEnemyRoutSec`). Best'ten belirgin geç ise eşleşme üst sınırı 3'e çıkar.
2. **Kenara yığılma.** `edgeStack` botuna karşı eşleştirme düşmanı yanal konuma göre dağıtır.
   Bizim karşısı boş birimler hepsi "taşan uç" olur ve yığının yanına sarar. İstenen bu, ama
   hepsi aynı uca koşarsa hat bir anda yan döner. Sınır: taşan uç sayısı ≤ 2, diğerleri yedek
   gibi kalır.
3. **Süvari ağırlıklı düşman.** Eşleştirme yalnızca düşman piyadesini sayar. Düşman süvarisi
   hattı vurduğunda yerel tehdit kuralı devralır, sorun yok.

**Ölçüm:** `gapMax` (hedef: best'ten küçük), `flankHits`, `edgeStack` botu.

### L4. Boşluk nöbeti

**Bayrak:** `gapWatch` (bool). **Sayı:** `AIConfig.gapWatch = { gapM: 4, minHoldTicks: 30 }`.

**Sorun:** `TeamAI._updateReserveDeployment` yedeği yalnızca bir ön hat birimi **yok
olduğunda** (`isDefeated`) ya da yakındaki bir müttefik sayıca ezildiğinde açıyor. Routing,
kırılmış veya geri itilmiş bir birimin açtığı boşluk görülmüyor. Deploy edilen yedek de boşluğa
değil, normal hat davranışıyla düşmana gidiyor (bölüm 0, madde 2).

**Tasarım:** ön hat birimleri yanal sıraya göre dizilir. Komşu kenarlar arası boşluk
`gapM`'yi `minHoldTicks` boyunca aşarsa ya da bir ön birim çoğunlukla routing durumdaysa boşluğun
orta noktası "delik" olur. En yakın deploy edilmemiş yedek (yoksa taşan uç) o noktaya **sabit
hedefle** gider. Yeni intent alanı: `intent.plugPoint = {x, z, facing, untilTick}`. Vardıktan
sonra `contact` ise normal `LineAssault` (eşleşme yeniden hesaplanır). Delik kapanırsa
(komşular yaklaştı) emir iptal edilir.

**Değişecek yerler:** `TeamAI._updateReserveDeployment` (yeni tetikleyici), `TeamAI._decide`
birim döngüsünde reserve dalından önce `intent.plugPoint` kontrolü (`_issueOrderIfChanged`),
`UnitIntent.js`'e alan eklenir (reset'te temizlenir).

**Çakışma:** `_flankThreatReflex` (kapalı olacak). T2 de yedek kullanıyor, öncelik T2'nin
(kanat ya da arka tehdidi boşluktan daha acil). Aynı yedeğe iki iş verilmez: tek bir
`reserveTasks` haritası tutulur.

**Başarısızlık tahmini:** boşluk ölçümü bir birimin bilinçli yan dönmesini (T2 refused flank)
ya da taşan ucun ayrılmasını delik sanar ve yedeği boşa harcar. Taşan uçlar ve T2 görevli
birimler boşluk hesabından çıkarılır. Yedek erken harcanırsa sonraki gerçek delik
kapanamaz: `minHoldTicks` bunu sınırlar.

**Ölçüm:** `gapMax` süresi (eşiği aşan toplam saniye), `flankHits`.

### A1. Okçu–hat zamanlaması

**Bayrak:** `archerContactTiming`.

**Tasarım:** `FocusFireCoordinator.assign`'a `lineSync` fazı ve `frontage` geçer:
- `approach` / `dress` / `advance` boyunca odak = bizim hattımızın merkezindeki birimin
  **eşleşme** hedefi (yoksa WinPlanner objective'i, bugünkü gibi). Ok ilk çarpacak birimi
  yumuşatır.
- `contact`'ta odak **melee'de olmayan** düşman birimlerine kayar (yaklaşan ikinci dalga, kanat
  tehdidi, okçular). T1'in tehdit listesinde bir birim varsa o önce gelir.

**Değişecek yerler:** `TeamAI._updateFocusFire` (bağlamı geçirir),
`FocusFireCoordinator._pickFocusTarget` içinde aday listesinin önüne bir tercih katmanı.
`focusFirePreferNearest` (weakened) yolu değişmez.

**Başarısızlık tahmini:** melee'deki düşmanı vurmak aslında daha verimli olabilir (zaten yaralı,
yerinde duruyor, arkadan vuruluyor). Bu iş best'ten kötü çıkarsa `contact` kuralı kaldırılır,
yalnızca yaklaşma kuralı kalır. **Ölçüm:** okçu başına isabet ve öldürme (`HeadlessRunner`
`stats` zaten ranged olaylarını sayıyor), `lossRatio`.

---

## 5. Tehdit, kuşatma, roller, deployment

### T1. ThreatMap v2

**Bayrak:** `threatMapV2` (eski `flankThreatReflex` kapalı kalır).

**Eski `ThreatMap.assess`'in eksikleri:** yalnızca süvari, tek döngülük hız (gürültülü), hedef
"en yakın geçiş" testi var ama kanat ya da arka ayrımı yok, melee'deki birimler süzülmüyor.

**Tasarım (`src/ai/ThreatMap.js` içinde yeni metot, eski `assess` olduğu gibi kalır):**
- Bütün düşman birimleri (piyade dahil), routing ve melee'dekiler hariç.
- Hız: son 3 karar döngüsündeki konumlardan üstel ortalama (α = 0.5). Durum:
  `Map<enemyId, {x, z, vx, vz, tick}>`.
- Bizim hat çerçevesi (L1 ekseni) ile düşmanın **tahmini temas noktası** ve süresi. Çarpacağı
  birimin hangi yüzü: hat eksenine göre açı < 60° ön, 60–120° kanat (sol/sağ), > 120° arka.
- Çıktı: `[{ enemy, target, eta, face: 'front'|'left'|'right'|'rear', power }]`.
  `power` = `UnitPower` (sim'de zaten var, `UncannyApproach` matchup'larıyla).
- Yalnızca `face !== 'front'` ve `eta ≤ horizonSec` (4 sn) olanlar tehdit sayılır. İki ardışık
  döngüde görünmeyen tehdit sayılmaz (histerezis).

**Sinyal:** birim merkezleri ve hızlar. **AIConfig:** `threatMapV2 = { horizonSec: 4, alpha: 0.5,
confirmCycles: 2, flankAngleDeg: 60, rearAngleDeg: 120 }`.

**Başarısızlık tahmini:** geniş yay çizen süvari 4 sn ufukta hep "geçiyor" görünür ve son anda
döner. Histerezis tepkiyi geciktirir. Ufuk büyütülürse yanlış alarm artar (eski ölçümde reflex
6 sn / 10 m daha kötüydü: −0.13). Bu yüzden T1 tek başına hiçbir emir vermez. Ölçüm T2 ile
birlikte yapılır, T1 için yalnızca bir log/sayaç: `flankRide` botunda tehdidin temastan kaç sn
önce görüldüğü (hedef ≥ 2.5 sn) ve yanlış alarm oranı.

### T2. Tehdide cevap merdiveni

**Bayrak:** `threatResponse`. T1 gerekli.

**Cevaplar (sırayla, ilk uyan uygulanır):**
1. **Süvari perdesi:** boşta (`seeking`, hedefsiz) bir kendi süvarimiz tehditten önce
   tehdidin yoluna yetişebiliyorsa (`eta_resp < eta_threat − 0.5 sn`, mesafe/`unitWalkSpeed`)
   tehdit birimine `issueAttackOrder` verilir. `FlankerBehavior._decideEscort` zaten benzer bir
   kalıp (escortThreatUnitId); yeni intent alanı `screenThreatUnitId` aynı yoldan okunur.
2. **Yedek kaydırma:** deploy edilmemiş bir yedek kanat noktasına yetişebiliyorsa **tehdidin
   temas noktasının 3 m iç tarafına** sabit hedefle gider (`intent.plugPoint`, L4 ile ortak),
   yüzü tehdide döner. Eski refleksin eksik olan yarısı bu.
3. **Uç birimi döndürme (refused flank):** tehdit edilen birim hat ucundaysa ve melee'de
   değilse yerinde tehdide döner (`issueMoveOrder(center, facingToThreat)`), mızrak birimiyse
   brace kendiliğinden gelir. 1 ve 2 yetişemiyorsa son çare.
4. **Okçu odağı:** A1 açıksa tehdit odak listesinin başına geçer.

**Durum:** `TeamAI._reserveTasks: Map<unitId, {kind:'plug'|'flank', untilTick}>`, tehdit
kaybolunca ya da `untilTick` geçince temizlenir.

**Değişecek yerler:** `TeamAI._decide` (`_flankThreatReflex` yerine
`_respondToThreats(threats, contexts)`), birim döngüsünde `intent.plugPoint` ve
`screenThreatUnitId` kontrolü, `FlankerBehavior._decideSeeking` başında `screenThreatUnitId`
okuması.

**Çakışmalar:** L3 eşleşmesi (dönen uç birim eşleşmeden çıkar), L4 (yedek havuzu ortak, T2
öncelikli), `ArcherSupportCoordinator` (süvari zaten bir okçuya eskortsa perde olmaz),
`HammerAndAnvilPlan` hammer rolü (plan aktifse o süvari perdeye çekilmez).

**Başarısızlık tahmini:** best'ten kötü olabileceği yer **sahte tehdit**. Oyuncunun süvarisi
kanada gider gibi yapar, yedek ya da süvarimiz oraya çekilir, oyuncu merkeze vurur. Eski reflex
de tam bu sınıftan oynak çıktı. Önlemler: T1 histerezisi, cevap yalnızca `power` ≥ hedefin
%30'u ise, aynı tehdide en fazla bir cevap, cevap süresi sınırlı (`untilTick` = eta + 5 sn).
**Ölçüm:** `flankRide` botu (`flankHits` düşmeli, yanlış alarmla harcanan yedek sayısı),
`arenaCavalry`, `infantryVsCavalry`. Zarar kapısı tüm senaryolarda.

### T3. Kendi kuşatmamız

**Bayrak:** `envelopWithOverlap` (L3 `overlapWrap` üzerine).

L3'teki taşan uçlar zaten yan vuruyor. T3 bunu süvariyle bağlar: taşan ucun sardığı düşman
birimi aynı zamanda süvarinin tercihli hedefi olur (WinPlanner objective'ini değiştirmeden,
`FlankerBehavior._pickFlankTarget`'a skor çarpanı: düşman zaten yandan tutuluyorsa ×0.7).
Böylece hammer–anvil planının en basit hali plan katmanı olmadan oluşur.

**Başarısızlık tahmini:** süvari mızrak birimini sarmaya gider. `ChargeReadiness` koridor
kontrolü bunu engellemeye devam eder, çarpan yalnızca ChargeReadiness'tan geçen hedefler
arasında sıralama yapar. **Ölçüm:** `wideVsNarrow`, `edgeStack`, ilk rout zamanı.

### R1. Roller (konuşlanma anında)

**Bayraklar:** `roleAwareSlots`, `cavalrySideChoice`.

`BattleLineFormation._classify` birimleri yalnızca yanal konuma göre sıralıyor. Yorumunda
belirtildiği gibi savaş ortasında slot sırası değişirse birimler formasyonu çaprazlamasına
geçer. Bu yüzden roller **yalnızca ilk karar döngüsünde** (ya da deployment'ta) uygulanır, sonra
sıra sabitlenir (`TeamAI._slotOrder` dizisi).
- **Kanat uçları:** düşman süvarisi varsa mızrak birimleri uçlara, kılıçlar merkeze.
- **Yedek tarafı:** yedek, düşman süvarisinin bulunduğu tarafa doğru kaydırılır
  (`reserveHoldDepth` aynı, yanal ofset düşman süvari ağırlık merkezine doğru 1/3).
- **Süvari tarafı** (`_assignFlankRole`'deki sabit `side = 1`): düşman süvarisinin **olmadığı**
  tarafa ya da düşman hattının daha zayıf ucuna. Düşman süvarisi bölünmüşse eski davranış.
- Birim türüne `aiRoles` alanı eklenmez (şimdilik). Sınıflar (`isSpearmen`, `isSwordsmen`,
  `isCavalry`, `isRanged`, `SpecialUnitTactics`) yeterli. Yeni bir sınıf gerektiğinde
  `UnitTypes`'a eklenir.

**Değişecek yerler:** `BattleLineFormation.computeContexts` (opsiyonel `slotOrder` ve
`flankSide`), `TeamAI` (ilk döngüde hesaplanıp saklanır).

**Başarısızlık tahmini:** arena senaryoları birimleri sabit konumlara koyuyor. Rol sırası
başlangıç konumundan farklıysa birimler ilk saniyelerde birbirinin önünden geçer ve
yaklaşma gecikir (best'ten kötü). Bu yüzden R1 **D1 ile birlikte**, konuşlanma çalıştırılan
senaryolarda ölçülür. Arena ayna senaryosunda R1'in zararsız olduğu kontrol edilir.

### D1. Deployment şablonları

**Bayraklar:** `deploymentTemplates` (bool). Şablonlar `src/deployment/templates/` altında.
`AIDeploymentDirector.decide` şimdilik her zaman `standard` döndürüyor ve tier bilmiyor.

**Değişiklikler:**
- `AIDeploymentDirector` yapıcısına `{ tierByTeamId }`. `decide` tier'ı okur, bayrak yoksa
  `standard`.
- `main.js` ve `AutoBattleRunner` `DeploymentPhase`'i kurarken director'a tier haritası
  geçirir (yalnızca experimental seçiliyken davranış değişir).
- Şablonlar (`StandardDeployment.computePlacements` arayüzüyle): `deepReserve` (düşman süvari
  gücü ≥ bizimkinin 1.5 katı: iki sıra, yedek oranı 0.35), `refusedFlank` (bir kanatta
  açıkça zayıfız: o kanat 4 m geride ve açılı), `archersForward` (düşman menzilli gücü düşük:
  okçular hat önünde 3 m). Seçim kuralı deterministik ve eşikli. `WeightedSelect` çeşitlilik
  için en sona eklenir (best'te çeşitlilik bir hedef, experimental'da önce güç ölçülür).

**Başarısızlık tahmini:** şablon kararları yalnızca kadroya bakıyor, harita bilinmiyor
(`DeploymentZone`). Su ya da sırt üstüne düşen bir şablon best'in düz hattından kötüdür.
Önlem: ilk sürümde yalnızca düz zemin bölgelerinde şablon. **Ölçüm:** M2'deki `beforeStart`
kancasıyla konuşlanmalı senaryolar, botlar dahil.

---

## 6. Ölçüm planı (özet)

| İş | Davranış kapısı (16 maç, bot) | Hedef ölçüt | Riskli senaryo |
|---|---|---|---|
| L1 | `straightAttack`, `holdDefence` | `contactSpreadSec`, yaklaşma süresi | nehir geçidi |
| L2 | `holdDefence`, `straightAttack` | `contactSpreadSec` ↓, ilk 20 sn `lossRatio` | `archersOnly`, `arenaArchers` |
| L3 | `edgeStack` | `gapMax` ↓, `flankHits` ↓ | `swordsVsSpears` (ilk rout zamanı) |
| L4 | `edgeStack`, `straightAttack` | eşik üstü boşluk süresi ↓ | `arenaCavalry` |
| A1 | `holdDefence` | ok öldürme/okçu, `lossRatio` | `arenaArchers` |
| T1 | `flankRide` | tehdidin erken görülme süresi, yanlış alarm | - (emir vermez) |
| T2 | `flankRide` | `flankHits` ↓, boşa harcanan yedek | `arenaCavalry`, `infantryVsCavalry` |
| T3 | `edgeStack` | ilk rout zamanı ↓ | `arenaCavalry` |
| R1+D1 | konuşlanmalı tüm botlar | `lossRatio` | konuşlanmasız ayna (zararsızlık) |

Her işten sonra: zarar kapısı (32 maç), sonra kabul (128 maç + bot başına 24). Bir iş kabul
edilmeden sonraki iş **onun üstüne** eklenmez. Reddedilen işin bayrağı kapalı kalır, kodu
durur (sonra yeniden denenebilir). Birden çok iş kabul edildikten sonra birlikte bir kez daha
kabul koşusu yapılır (etkileşim kontrolü).

Ölçütlerde dikkat:
- Margin yalnızca maç sonunda ölçülüyor ve 3000 tik sınırı beraberlik üretiyor. Kabul
  koşularında sınır 4500 tik (senaryo `maxTicks`'i zaten 4500, `AiArena` 3000 ile eziyor).
- `HeadlessRunner` dönüşünde `startSnapshot` da maç sonunda alınıyor (iki snapshot aynı).
  Kayıp ölçütleri `onTick`'in tik 0'da aldığı sayıma dayanmalı.
- Gürültü değeri M1'de gerçek σ ile güncellenmeli. Yukarıdaki maç sayıları σ = 0.4
  varsayımıyla hesaplandı.

---

## 7. Bayrak özeti (experimental)

```js
AITierConfig.experimental = {
  ...AITierConfig.best_possible,
  // eski denemeler, kapalı (docs/ai-arena-results.md)
  enabledPlans: [], normalizeSelectScores: false, useConcentrationAggressiveness: false,
  flankThreatReflex: false,
  // yeni işler, sırasıyla açılır
  lineAxisFromLineUnits: false, lineForwardCapMode: null, lineForwardCapMult: undefined, // L1
  lineSync: false,                                                                      // L2
  frontageHold: false, overlapWrap: false,                                              // L3
  gapWatch: false,                                                                      // L4
  archerContactTiming: false,                                                           // A1
  threatMapV2: false, threatResponse: false, envelopWithOverlap: false,                 // T1-T3
  roleAwareSlots: false, cavalrySideChoice: false, deploymentTemplates: false           // R1, D1
};
```

`AIConfig`'e yalnızca yeni gruplar eklenir (`lineSync`, `gapWatch`, `threatMapV2`). Mevcut
sayıların hiçbiri değişmez, çünkü best de onları okuyor.

---

## İlk uygulanacak 3 iş

1. **M1 + M2'nin çekirdeği:** taraf yanlılığı doğrulaması, 4 yönlü ayna, güven aralıklı rapor,
   `contactSpreadSec` / `gapMax` / `lossRatio` ölçütleri ve iki bot (`straightAttack`,
   `holdDefence`). Diğer üç bot L3/T2'den önce eklenir.
2. **L1:** eksen yalnızca hat birimlerinden, "geride kalan komşu" ileri sınırı,
   `lineForwardCapMult`. Ucuz bir iş ve L2'nin ölçüleri buna dayanıyor.
3. **L2 (LineSync):** approach → dress → advance / receive → contact. Önce davranış kapısı
   (`contactSpreadSec`), sonra zarar ve kabul koşuları.
