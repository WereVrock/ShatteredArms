# Best AI (`best_possible`) — İyileştirme Önerileri

Kapsam: `AITierConfig.best_possible` ile oynayan savaş AI'ı (`src/ai/`). Öneriler
koddaki mevcut duruma ve `prtcls/protocols/combat-ai.prtcl` yol haritasına göre
yazıldı. Yol haritasındaki **non-goal**'lara uyuldu: oyuncu modellemesi yok,
fog of war yok, kayan zorluk ayarı yok.

Öncelik sırası: **önce ölçüm**, sonra mevcut ama kapalı olan parçaları açmak,
sonra yeni yetenekler.

---

## Mevcut durumun özeti

| Konu | Durum | Nerede |
|---|---|---|
| Plan katmanı (B1–B4) | Yazılmış, çalışıyor | `PlanScheduler.js`, `PlanRiskGate.js`, `WeightedSelect.js` |
| Combined Arms / Hammer & Anvil | Yazılmış ama **best'te kapalı** (`enabledPlans: []`) | `AITierConfig.js`, `ai/plans/` |
| Retreat planı | Çalışıyor, ama valiant defence varsayılan açık olduğu için nadiren tetiklenir | `BattleAI.js`, `RetreatPlan.js` |
| Tier knob'ları | `reactionDelayTicks`, `telegraphing`, `concentrationAggressiveness`, `chargeReadinessBar` **hiçbir yerde okunmuyor** | `AITierConfig.js` yorumları |
| Stance | Başta bir kez seçiliyor; yalnızca defence→offence geçişi var | `TeamAI._decide()` |
| Deployment | Tek şablon (`standard`), düşman dizilişine bakmıyor | `AIDeploymentDirector.js` |
| Davranış seçimi | Yalnızca `isCavalry` / `isRanged` / diğer | `UnitBehaviorRegistry.js` |
| Rastgelelik | `Math.random` (AI'da 2 yer, sim'de ~10 dosya), seed'siz | `WeightedSelect`, `FlankerBehavior`, `sim/*` |
| AI-vs-AI koşucu | Var (kampanya için) | `campaign/AutoBattleRunner.js`, `AutoCampaignBatch.js` |

Yol haritasındaki `!id urgent` notu hâlâ geçerli: AI tutarlı bir hat tutmuyor,
koordineli hareket organize etmiyor, oyuncunun dizilişine göre plan yapmıyor ve
gelmekte olan kuşatma/yan saldırıyı önceden görmüyor.

---

## 1. Önce ölçüm altyapısı (en yüksek öncelik)

Şu an bir değişikliğin best AI'ı güçlendirip güçlendirmediğini sayıyla
görmenin yolu yok. Aşağıdakilerin tamamı buna dayanıyor.

### 1.1 Seed'li rastgelelik
- `Math.random` yerine sim ve AI'a enjekte edilen tek bir `rng` (ör. `mulberry32`,
  zaten `render/camp/CampMath.js` içinde var; `sim/` içine kopyası/ortak util).
- `BattleSimulation` ve `BattleAI` bir `seed` alsın; AI kendi akışını kullansın
  (sim ile aynı akışı paylaşırsa AI'daki bir değişiklik savaş sonucunu
  "şans" yüzünden de değiştirir, A/B gürültülü olur).
- Kazanç: aynı seed ile hata yeniden üretilebilir, A/B karşılaştırması adil olur.

### 1.2 AI Arena (A/B turnuvası)
`AutoBattleRunner` üzerine ince bir katman:
- **Aday config vs referans config**, ikisi de best tier tabanlı (ör. aday =
  `best_possible` + `enabledPlans: ['hammer_and_anvil']`).
- Her senaryo × N seed × **iki taraf da değiştirilerek** (ayna maç; harita/taraf
  avantajını iptal eder).
- Senaryo havuzu: simetrik ordular, asimetrik (süvari ağır / okçu ağır / goblin
  sürüsü / iskelet), arazili haritalar (su, sırt, volkan).
- Metrikler: kazanma oranı, güç kaybı oranı (`UnitPower`), savaş süresi, plan
  başlatma / tamamlama / iptal sayıları, süvari şarjlarının "temiz iniş" oranı.
- Çıktı: konsola + JSON. `admin.html` içinde bir panel olabilir
  (`AiCampaignPanel.js` benzeri).
- Kural: best'e giren her değişiklik arena'da referansı **istatistiksel olarak
  geçmeli** (ör. ≥200 maç, %95 güven aralığı 0.5'in üstünde).

### 1.3 Davranış regresyon senaryoları
`src/headless/scenarios/` zaten var. Arena genel gücü ölçer; senaryolar ise
belirli hataların geri gelmediğini. Yeni eklenecekler (öneri):
- `lineHoldsCoherent` — hat ilerlerken birimler arası boşluk eşiği aşmıyor.
- `flankThreatAnswered` — oyuncu süvarisi kanada dolanırken yedek/süvari
  temastan önce karşılıyor.
- `hammerAnvilLands` — pin + şarj, objective ölünceye kadar.
- `noCavIntoSpears` — süvari, cephesi dönük mızrak bloğuna şarj etmiyor.

---

## 2. Hazır ama kapalı olanları aç

### 2.1 Plan havuzunu best'te etkinleştir
`best_possible.enabledPlans: []` — `CombinedArmsPlan` ve `HammerAndAnvilPlan`
yazılmış ama best'te hiç çalışmıyor. Yol haritasına göre best'te **tüm planlar**
uygun olmalı.
1. Arena'da `enabledPlans: ['combined_arms']`, `['hammer_and_anvil']` ve ikisi
   birlikte, ayrı ayrı denensin.
2. Hangisi kaybettiriyorsa logdan (`AIDebugLog.planDissolve`) iptal nedenlerine
   bakılsın: faz zaman aşımı mı, pin hiç gelmedi mi, hammer yolda mı öldü?
3. Nedeni düzeltip açık bırak.

### 2.2 Plan skorlarını veriyle kalibre et
`evaluate()` içindeki `successProb`, `upside`, `downside` sabit sayılar
(ör. H&A: `0.5 ± 0.15`, downside `0.6`). Arena her plan için
"oluşturuldu → tamamlandı / iptal" ve sonrasında güç farkı değişimini
kaydetsin; bu sayılar gerçek oranlardan türetilsin. Risk kapısı ve
WeightedSelect ancak skorlar gerçeğe yakınsa anlamlı karar verir.

### 2.3 WeightedSelect ölçeği
- Sıcaklık (`0.4`) skorların ölçeğinden bağımsız. EV'ler ~0..1 aralığında;
  0.1 fark → ağırlık oranı ~0.78, yani eşik içindekiler arasında neredeyse
  eşit seçim. Öneri: skorları karar noktası başına `[0,1]`'e normalize et ya da
  sıcaklığı skor aralığına göre ölçekle.
- Kalite eşiği `best - (1-f)·|best|` — `best` sıfıra yakınken bant çöküyor,
  negatifken anlamı değişiyor. Normalize skorla bu da düzelir.
- Best için hedef: "aynı açılışta farklı ama hep iyi" (B4). Arena'da aynı seed
  dışında farklı seed'lerle plan seçim dağılımını raporla.

### 2.4 Okunmayan tier knob'ları
`reactionDelayTicks`, `telegraphing`, `concentrationAggressiveness`,
`chargeReadinessBar` config'de duruyor ama kullanılmıyor. Ya bağla ya sil:
- `concentrationAggressiveness` (best `1.2`): `_assignWeakPointBias` ve
  `EnemyLineAnalysis` detour limitine çarpan olarak bağlanabilir — best'in
  zayıf noktaya daha sert yüklenmesi tam istenen şey.
- `chargeReadinessBar: 'permissive'`: `ChargeReadiness.assess` eşiğine bağlanabilir
  (posture leniency ile aynı mekanizma).
- Diğer ikisi weakened'e ait; best açısından nötr.

---

## 3. Hat bütünlüğü ve senkron temas (`!id urgent`)

En görünür zayıflık. Öneriler:
- **Hat bütünlüğü ölçüsü**: line birimlerinin hat ekseni (`formation.getLineAxis`)
  üzerindeki boşluk/örtüşme ve öne/geriye sarkma. Eşik aşılınca öndeki
  bekler, geridekiler yetişir.
- **Senkron temas**: her line birimi için temasa varış süresi tahmin edilsin
  (mesafe / yürüyüş hızı, `RunDirector` koşu kararı dahil). En geç varacak olana
  göre öndekiler yavaşlasın — böylece hat tek tek değil, birlikte çarpar.
- **Okçu–hat koordinasyonu**: okçular hat temasa girene kadar atış
  pozisyonunu korusun, temas anında hedefi hattın vuracağı birime çevirsin
  (`FocusFireCoordinator` zaten objective'i okuyor; zamanlama eksik).

## 4. Tehdit okuma: kuşatma ve yan saldırıyı önceden görmek

Şu an envelopment tespiti yalnızca **defence stance'te** ve yalnızca
stance'i offence'a çeviriyor (`_qualifyingEnvelopmentCandidates`).
- Ayrı bir **ThreatMap** (her karar döngüsünde): düşman süvari/hızlı
  birimlerin hız vektörü → tahmini temas noktası ve süresi, hattın hangi
  kanadına vardığı.
- Cevaplar (öncelik sırasıyla): yedek birimi o kanada kaydır
  (`ReserveBehavior` / `_updateReserveDeployment`), kendi süvarisini perdeye
  ata (yol haritası `!id cavalry` görev 4), uçtaki birimi kanada döndür
  (refused flank, E1).
- Stance'ten bağımsız çalışmalı; offence'tayken de kanat korunmalı.
- Bu "oyuncu modellemesi" değil: yalnızca anlık dünya durumunu okuyor.

## 5. Stance / posture

- Stance tek yönlü (defence→offence, geri dönüş yok). Bu bilinçli bir karar
  ve titreşimi önlüyor. Yine de best için dar bir istisna değerlendirilebilir:
  kendi süvarisi öldü + düşman okçu üstünlüğü yok + iyi bir savunma arazisi
  varsa offence→defence. Histerezis ve tek seferlik kural ile.
- Posture (press/hold) parametreleri `AIConfig.posture` üzerinden zaten
  tüketiliyor; arena ile `press`'in gerçekten fark yarattığı doğrulanmalı (C3
  kabul kriteri).

## 6. Deployment: düşman dizilişine göre şablon

`AIDeploymentDirector` her zaman `standard` döndürüyor; altyapı yeni şablona
hazır. Düşman rosterını okumak tasarıma uygun (yorumda açıkça yazıyor).
- **Deep reserve**: düşman süvarisi güçlüyse ikinci hat + kanat yedeği.
- **Refused flank**: bir kanatta açıkça zayıfsak o kanadı geri çek.
- **Okçu önde / arkada**: düşman okçu üstünlüğüne göre.
- Seçim `WeightedSelect` ile (tekrar oynanışta hep aynı açılış olmasın).

## 7. Birim rolleri (`!id roles`)

`UnitBehaviorRegistry` yalnızca süvari / menzilli / diğer ayrımı yapıyor.
Hounds, chargob, mürettebatlı yaylılar, kısa mızraklar ayrı yollarla
(`SpecialUnitTactics`, `ChargobDirector`, `HoundDirector`) idare ediliyor.
- Unit type'a `aiRoles: ['line', 'shock', 'screen', 'skirmish', 'pursuit']` gibi
  bir alan; behavior ve plan rol ataması bunu okusun.
- Atlı okçu gibi çift rollü birimlerde AI duruma göre rol seçsin.
- Yeni birim eklemek AI'ı şaşırtmasın (yol haritasındaki asıl amaç).

## 8. Karar döngüsü ve refleksler

Best 15 tikte bir (~1 sn) karar veriyor. Çoğu şey için yeterli, ama:
- **Refleks katmanı** (taksonomideki 4. kova): "süvari 2 sn içinde kanada
  çarpacak", "okçu biriminin önü açıldı" gibi eşik olayları karar döngüsünü
  beklemeden tek seferlik tepki üretsin. `onVolleyFired` zaten bu tip bir kanca.
- Daha fazla hesap gerekirse `AIProfiler` ile bütçe tutulsun
  (`docs/profiling.md`); arena aynı zamanda AI tik maliyetini raporlasın.

## 9. Yeni taktikler (yol haritası E/F)

Ancak 1–4 bittikten sonra. Plan altyapısı hazır olduğu için her biri ucuz:
- **E1 Refused flank** — 4. madde ile doğal olarak gelir.
- **E3 Double envelopment** — iki süvari grubu varsa.
- **F2 Echelon / rotasyon** — yorgunluk soldier düzeyinde var; birim düzeyinde
  toplanıp yorgun ön birim geri, taze yedek öne.
- **F1 Feigned retreat** — soldier'da "savaşabilir geri çekilme" durumu ister,
  en pahalısı; en sona.

## 10. Belgeler

- `combat-ai.prtcl` non-goal'ları "terrain awareness yok" diyor ama
  `terrainAware` tier knob'u ve `TerrainSense` / `TerrainPositioning` var.
  Protokol güncellenmeli.
- Best tier'ın "tam bilgi" (omniscient) olduğu oyuncuya zorluk açıklamasında
  yazılmalı (protokolde istenmiş).

---

## Önerilen sıra

1. Seed'li RNG + AI Arena (1.1, 1.2)
2. Best'te planları aç + kalibre et (2.1, 2.2, 2.3)
3. Ölü knob'ları bağla (2.4)
4. Hat bütünlüğü + senkron temas (3)
5. ThreatMap + kanat cevabı (4)
6. Deployment şablonları (6)
7. Roller, refleksler, yeni taktikler (7, 8, 9)

Her adım arena'da referansı geçmeden best'e girmesin; geçerse
`Version.js` içinde `balanceVersion` artışı gerekip gerekmediğine bakılsın
(AI gücü skorları etkiliyorsa).
