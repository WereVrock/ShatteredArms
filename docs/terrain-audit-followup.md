# Biome ve su kontrolü — sonraki seans

Tarih: 14 Aralık 2026. Kullanıcı kapsamı daralttı: gerekli kapanış işleri tamamlandı;
aşağıdaki açık görsel incelemeler başka seansa bırakıldı. Yeni seansın başlangıç notu budur.
Deploy yapılmadı. Sabahki devam çalışmasında hibernate planlanmadı.

## Tamamlananlar

- [x] Su kontrolü artık hareketin tüm çizgisini ve birimin yarıçapını kontrol ediyor.
  Hızlı hareketle su şeridini atlama, çapraz köşe kesme ve kıyıya taşma engelleniyor.
- [x] Su içindeki doğma/eski güvenli konum için kuru zemin araması eklendi.
- [x] Konuşlandırmada askerler ve eşlikçi hayvanlar kontrol ediliyor.
  ChargobPack.snap bakıcıları da taşıdığından kontrol bütün snap işlemlerinden sonra yapılıyor.
- [x] Seaside kütük tekneleri yerine gövde, oturak, direk ve toplanmış yelken modeli eklendi.
  Uygun su alanı olmayan demirleme noktaları atlanıyor; iskele uç yüksekliği düzeltildi.
- [x] Son harita sınırı düzeltmesinin birimi suya taşıması engellendi.
  Kurtarma noktası oynanabilir sınırlar içinde seçiliyor; routing/shattered çıkışı korunuyor.
- [x] İlgili değişiklikler gözden geçirildi, mimari ve proje notları güncellendi.
  Önceden mevcut diğer çalışma değişiklikleri geri alınmadı.

## Doğrulama kaydı

Önceki gece tarayıcıda geçti:

- Hareket çizgisi, çapraz köşe, kıyı yarıçapı ve su içinden kurtarma testleri.
- 64 birim türü ve toplam 18 eşlikçi hayvanla konuşlandırma.
- Altı türle 150 tick suya doğru hareket: swordsman, horsemen, goblinHoundHandler,
  goblinChargob, orcBeastRider, freeFolkHorseHerder.
- Mevcut houndsAcrossWater senaryosu: 600 tick; hound'lar suyun çevresinden geçti.
- 13 biome + auto, seed 1/17/93: 42 haritada sonlu yükseklikler ve su hücrelerinin
  engelli olması; üretilen 2 teknenin merkezi suda.
- Tekne yakın görünümü incelendi. Terrain viewer 13 biome için 52 görüntü üretti;
  hepsi tek tek görsel olarak incelenmiş değildir.

Sabahki son düzeltmeden sonra tarayıcıda geçti:

- `http://localhost:8014/tools/terrain-audit.html?boundary=1`
- Hareket/kıyı temel kontrolleri; kıyı sınırında iç ve dış eski güvenli konumdan kurtarma;
  güvenli konumun güncellenmesi; routing çıkışının korunması.
- Sonuç: `COMPLETE: focused boundary regression`.
- 42 harita taraması tekrar edilmedi; son değişiklik harita üretimini değiştirmiyor.

## Ertelenen işler — henüz doğrulanmış hata sayılmamalı

1. [ ] **Su oyma işleminin dış köşeleri.** `src/sim/TerrainHeightGenerator.js` içindeki
   `carveWater`: `cellIx1/cellIz1` ile `vertIx1/vertIz1` sınırlarını kontrol et.
   Region terrain bounds'a eşitse son köşe satırı/sütunu dışarıda kalıyor olabilir.
   Önce tümü su olan, yüksek başlangıç köşeli küçük bir haritada yeniden üret;
   yalnızca doğrulanırsa düzelt. Önceki 42 harita testi bunu özel olarak ölçmüyor.
2. [ ] **Uzak kıyı birleşimi.** `terrain-test.html`, seed 1, Seaside ve Riverlands
   overview: uzakta düz mavi kama ve Seaside sağ kıyıda basamaklı/rampalı birleşim
   görüldü. `src/render/HorizonView.js` başlangıç noktası; sebep henüz doğrulanmadı.
   Viewer'da terrain bounds ve active region farklı olduğundan bunu 1. maddeyle
   aynı hata varsayma. Önce aynı görüntüde yeniden üret.
3. [ ] **Kalan görsel inceleme.** Woodland, Highland, Arid, Ruins, Steppes, Jungle,
   Wasteland, Oasis. Grassland, Marsh, Riverlands, Seaside ve Volcanic overview'larına
   bakıldı; bu bütün açılar ve seed'ler için onay değildir.

## Çalışmaya devam ederken

- Önce bu notu oku; tamamlanan genel taramayı sebepsiz tekrarlama. İlgili bir değişiklik
  yapılırsa yalnızca ona uygun testi çalıştır. Deploy ancak kullanıcı isterse.
- Kullanıcının sunucusu port 8014. Düzenlenen modülleri `cache: 'reload'` ile yenile;
  audit sayfası kendi değişen modüllerini yüklemeden önce bunu yapar.
- Çalışma ağacında bu işten önce de çok sayıda değişiklik vardı. Genel reset/restore yapma.
- Su engeli, sınır kurtarması ve konuşlandırma geçerli kuru alan bulunmasını varsayıyor;
  tamamen engelli sentetik harita için oynanabilir bir hedef üretmiyor.
