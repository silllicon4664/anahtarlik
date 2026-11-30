-- Başlangıç verisi: resmî hesap (Kıpır ekibi, rank dışı), rozet kataloğu, uygulamada hazır resmî işler.
-- Kaynak: site/web/src/veri/ogeler.json (durum=yayinda) ve site/sunucu/src/rank.ts. Önizlemeler sitedeki statik GIF'ler.
-- <alan-adi> yerine sitenin adresini yaz. Kurulum: npx wrangler d1 execute kipir-atolye --remote --file=seed.sql
INSERT OR IGNORE INTO users (id, handle, display_name, role, official, age_band, kvkk_ack_at) VALUES ('resmikipir01', 'kipir', 'Kıpır ekibi', 'resmi', 1, '16+', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
INSERT OR IGNORE INTO profile_settings (user_id, avatar, palette, banner, title, bio) VALUES ('resmikipir01', '0111111012222221122242211232222112222221111111111111155101111110', '["","kasa","ekran","gunes","mandalina","murekkep"]', 'mandalina', 'Resmî atölye', 'Kıpır''ı yapan ekip.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('ilk-is', 'İlk iş', 'İlk işin yayına çıktı.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('kurucu', 'Kurucu', 'Atölyenin ilk 50 hesabından birisin.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('gifci', 'GIF''çi', '5 GIF''in yayında.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('kadranci', 'Kadrancı', '3 saat kadranın yayında.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('cok-yonlu', 'Çok yönlü', 'Resim, GIF ve saat kadranı: üçünden de en az birer iş.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('tema-5', 'Tema avcısı', '5 haftalık temaya katıldın.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('secki', 'Seçkide', 'Bir işin haftanın seçkisine girdi.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('yuz-oy', 'Yüz oy', 'Tek bir işin 100 oy aldı.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('nobetci', 'Nöbetçi', '5 bildirimin yerinde çıktı.');
INSERT OR IGNORE INTO badges (id, name, condition) VALUES ('oyun-yapimcisi', 'Oyun yapımcısı', 'Önerdiğin oyun imzalanıp yayına çıktı.');
INSERT OR IGNORE INTO works (id, user_id, type, title, summary, description, license, state, preview_url, published_at, created_at) VALUES ('sarkac', 'resmikipir01', 'oyun', 'Çift sarkaç', 'Kaosun canlı gösterisi', 'İki kollu bir sarkaç, başlangıçtaki minicik farkla bambaşka yollar çizer. Kollar ayrıldıkça süre sayacı ilerler.', 'kisisel', 'yayinda', 'https://<alan-adi>/medya/oyun/sarkac.gif', '2026-11-09T00:00:00.000Z', '2026-11-09T00:00:00.000Z');
INSERT OR IGNORE INTO tags (name, slug) VALUES ('fizik', 'fizik');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'sarkac', id FROM tags WHERE slug = 'fizik';
INSERT OR IGNORE INTO works (id, user_id, type, title, summary, description, license, state, preview_url, published_at, created_at) VALUES ('diyalog', 'resmikipir01', 'oyun', 'Sohbet', 'İki karakter durmadan konuşur', 'İki küçük karakter konuşma baloncuklarıyla sohbet eder.', 'kisisel', 'yayinda', 'https://<alan-adi>/medya/oyun/diyalog.gif', '2026-11-09T00:00:00.000Z', '2026-11-09T00:00:00.000Z');
INSERT OR IGNORE INTO tags (name, slug) VALUES ('karakter', 'karakter');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'diyalog', id FROM tags WHERE slug = 'karakter';
INSERT OR IGNORE INTO works (id, user_id, type, title, summary, description, license, state, preview_url, published_at, created_at) VALUES ('mantar', 'resmikipir01', 'oyun', 'Cıvık mantar', 'Kendi kendine büyüyen canlı ağ', 'Yem arayan bir cıvık mantar ağı karanlıkta parlayan damarlar örer.', 'kisisel', 'yayinda', 'https://<alan-adi>/medya/oyun/mantar.gif', '2026-11-09T00:00:00.000Z', '2026-11-09T00:00:00.000Z');
INSERT OR IGNORE INTO tags (name, slug) VALUES ('doğa', 'doga');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'mantar', id FROM tags WHERE slug = 'doga';
INSERT OR IGNORE INTO tags (name, slug) VALUES ('simülasyon', 'simulasyon');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'mantar', id FROM tags WHERE slug = 'simulasyon';
INSERT OR IGNORE INTO works (id, user_id, type, title, summary, description, license, state, preview_url, published_at, created_at) VALUES ('lav', 'resmikipir01', 'oyun', 'Lav lambası', 'Yavaşça yükselen sıcak mum', 'Isınan mum yükselir, soğuyunca iner. Masada bekleyen anahtarlık için sakin bir ekran.', 'kisisel', 'yayinda', 'https://<alan-adi>/medya/oyun/lav.gif', '2026-11-09T00:00:00.000Z', '2026-11-09T00:00:00.000Z');
INSERT OR IGNORE INTO tags (name, slug) VALUES ('sakin', 'sakin');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'lav', id FROM tags WHERE slug = 'sakin';
INSERT OR IGNORE INTO works (id, user_id, type, title, summary, description, license, state, preview_url, published_at, created_at) VALUES ('pinpon', 'resmikipir01', 'oyun', 'Masa tenisi', 'İki bot karşılıklı oynar', 'İki oyuncu spot ışıkları altında bitmeyen bir maç yapar.', 'kisisel', 'yayinda', 'https://<alan-adi>/medya/oyun/pinpon.gif', '2026-11-09T00:00:00.000Z', '2026-11-09T00:00:00.000Z');
INSERT OR IGNORE INTO tags (name, slug) VALUES ('spor', 'spor');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'pinpon', id FROM tags WHERE slug = 'spor';
INSERT OR IGNORE INTO tags (name, slug) VALUES ('bot', 'bot');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'pinpon', id FROM tags WHERE slug = 'bot';
INSERT OR IGNORE INTO works (id, user_id, type, title, summary, description, license, state, preview_url, published_at, created_at) VALUES ('saat', 'resmikipir01', 'saat', 'Saat', 'Kadranı telefonda seç, ibreleri kart çevirir', 'Kadran telefonda çizilip pakete eklenir, ibreleri anahtarlık kendisi ilerletir; uygulama kapansa da saat durmaz. Uygulamada 7 kadran var: klasik, dijital, gece, pirinç, sarkaçlı, retro, su saati.', 'kisisel', 'yayinda', 'https://<alan-adi>/medya/oyun/saat.gif', '2026-11-11T00:00:00.000Z', '2026-11-11T00:00:00.000Z');
INSERT OR IGNORE INTO tags (name, slug) VALUES ('kadran', 'kadran');
INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT 'saat', id FROM tags WHERE slug = 'kadran';
