-- Kıpır Atölye: D1 (SQLite) şeması. Kurulum: npx wrangler d1 execute kipir-atolye --remote --file=schema.sql
-- Zamanlar ISO 8601 UTC metin. Kimlikler rastgele metin (yardimci.ts kimlik()).
-- Durumlar: src/durum.ts ile aynı (beklemede, taraniyor, inceleme, yayinda, ret, kaldirildi, kilitli).
PRAGMA foreign_keys = ON;

-- ---------- Hesaplar ----------
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,                       -- takma ad, küçük harf (kurallar.ts TAKMA_AD)
  display_name TEXT NOT NULL,
  email TEXT UNIQUE,                                 -- gizli; giriş kodu ve önemli bildirim için
  email_verified INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'uye' CHECK (role IN ('uye', 'yonetici', 'resmi')),
  official INTEGER NOT NULL DEFAULT 0,               -- resmî hesap rank dışı
  founder INTEGER NOT NULL DEFAULT 0,                -- ilk 50 hesap (Kurucu rozeti)
  age_band TEXT NOT NULL CHECK (age_band IN ('16+', 'veli')),
  kvkk_ack_at TEXT NOT NULL,                         -- aydınlatma metni onay zamanı
  xp INTEGER NOT NULL DEFAULT 0,                     -- xp_events toplamının önbelleği
  banned INTEGER NOT NULL DEFAULT 0,
  upload_blocked_until TEXT,
  report_blocked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS users_created ON users (created_at);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (provider, provider_user_id)
);
CREATE INDEX IF NOT EXISTS oauth_user ON oauth_accounts (user_id);

-- Oturum: tarayıcıda yalnız belirteç (HttpOnly çerez), burada SHA-256 özeti
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires_at);

-- Kimliği doğrulanmış ama henüz takma ad / KVKK / yaş adımını bitirmemiş giriş (15 dk)
CREATE TABLE IF NOT EXISTS pending_signups (
  id_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'google', 'eposta')),
  provider_user_id TEXT NOT NULL,
  email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  suggested_handle TEXT,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------- İşler ----------
CREATE TABLE IF NOT EXISTS works (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('resim', 'gif', 'saat', 'oyun')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'beklemede'
    CHECK (state IN ('beklemede', 'taraniyor', 'inceleme', 'yayinda', 'ret', 'kaldirildi', 'kilitli')),
  current_version_id TEXT,                           -- yayındaki sürüm
  preview_url TEXT,                                  -- yalnız resmî işler: sitedeki statik önizleme
  hidden_reason TEXT,                                -- bildirimle gizlendiyse neden
  vote_count INTEGER NOT NULL DEFAULT 0,
  send_count INTEGER NOT NULL DEFAULT 0,
  sub_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  published_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS works_state_published ON works (state, published_at DESC);
CREATE INDEX IF NOT EXISTS works_state_votes ON works (state, vote_count DESC);
CREATE INDEX IF NOT EXISTS works_state_sends ON works (state, send_count DESC);
CREATE INDEX IF NOT EXISTS works_type_state ON works (type, state, published_at DESC);
CREATE INDEX IF NOT EXISTS works_user_state ON works (user_id, state);

CREATE TABLE IF NOT EXISTS versions (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  no INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'beklemede'
    CHECK (state IN ('beklemede', 'taraniyor', 'inceleme', 'yayinda', 'ret', 'kaldirildi', 'kilitli')),
  r2_key TEXT,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT,
  scan_score REAL,
  scan_provider TEXT,
  scan_detail TEXT,
  note TEXT NOT NULL DEFAULT '',
  uploader_ip TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at TEXT,
  reviewed_by TEXT,
  review_reason TEXT,
  UNIQUE (work_id, no)
);
CREATE INDEX IF NOT EXISTS versions_state ON versions (state, created_at);
CREATE INDEX IF NOT EXISTS versions_sha ON versions (sha256);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS work_tags (
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (work_id, tag_id)
);
CREATE INDEX IF NOT EXISTS work_tags_tag ON work_tags (tag_id);

-- ---------- Etkileşim ----------
-- Bir kullanıcı bir işe bir oy. Kendi işine oy uygulama katmanında reddedilir.
CREATE TABLE IF NOT EXISTS votes (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, work_id)
);
CREATE INDEX IF NOT EXISTS votes_work_time ON votes (work_id, created_at);

-- Kıpır'a gönderim (uygulama bildirir). Bir kişi bir işi kaç kez gönderirse göndersin bir satır.
CREATE TABLE IF NOT EXISTS sends (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, work_id)
);
CREATE INDEX IF NOT EXISTS sends_work_time ON sends (work_id, created_at);

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('is', 'kullanici')),
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, target_type, target_id)
);
CREATE INDEX IF NOT EXISTS subscriptions_target ON subscriptions (target_type, target_id);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  public INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS collections_user ON collections (user_id);
CREATE TABLE IF NOT EXISTS collection_items (
  collection_id TEXT NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (collection_id, work_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'yayinda' CHECK (state IN ('yayinda', 'gizli', 'silindi')),
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS comments_work ON comments (work_id, state, created_at);
CREATE INDEX IF NOT EXISTS comments_user ON comments (user_id, created_at);

-- ---------- Denetim ----------
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('is', 'yorum', 'kullanici')),
  target_id TEXT NOT NULL,
  reporter_id TEXT REFERENCES users (id) ON DELETE SET NULL,   -- girişsiz bildirim olabilir
  reporter_ip TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('cinsel', 'siddet', 'nefret', 'kisisel', 'telif', 'spam', 'cocuk', 'diger')),
  note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'acik' CHECK (state IN ('acik', 'gecerli', 'gecersiz')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  resolved_at TEXT,
  resolved_by TEXT
);
CREATE INDEX IF NOT EXISTS reports_state ON reports (state, created_at);
CREATE INDEX IF NOT EXISTS reports_target ON reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS reports_reporter ON reports (reporter_id, state);

CREATE TABLE IF NOT EXISTS moderation_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  version_id TEXT REFERENCES versions (id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('yeni', 'surum', 'bildirim', 'itiraz', 'oy_patlamasi', 'cocuk')),
  priority INTEGER NOT NULL DEFAULT 0,               -- 100: çocuk istismarı şüphesi, önizlemesiz
  state TEXT NOT NULL DEFAULT 'bekliyor' CHECK (state IN ('bekliyor', 'karar')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at TEXT,
  decided_by TEXT,
  decision TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS moderation_queue_open ON moderation_queue (state, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS moderation_queue_work ON moderation_queue (work_id, state);

-- Engel listesi: IP, cihaz kimliği, dosya özeti (reddedilen / kilitlenen içeriğin yeniden yüklenmesi), kullanıcı
CREATE TABLE IF NOT EXISTS blocklist (
  kind TEXT NOT NULL CHECK (kind IN ('ip', 'cihaz', 'sha256', 'kullanici')),
  value TEXT NOT NULL,
  reason TEXT NOT NULL,                              -- 'ret', 'csam', 'spam', ...
  until TEXT,                                        -- NULL: süresiz
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (kind, value)
);

-- Çocuk istismarı şüphesiyle kilitlenen içerik: dosya silinmez (delil), açılmaz; ihbar kaydı (denetim belgesi 3.1)
CREATE TABLE IF NOT EXISTS legal_holds (
  version_id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL,
  r2_key TEXT,
  sha256 TEXT,
  uploader_id TEXT,
  uploader_ip TEXT,
  source TEXT NOT NULL,                              -- 'ozet_eslesme', 'bildirim', 'yonetici', 'cloudflare'
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reported_at TEXT,                                  -- ihbarweb / savcılık bildirimi zamanı (elle)
  report_ref TEXT,
  destroyed_at TEXT                                  -- makam talimatıyla imha
);

-- ---------- Rank ----------
-- Her XP olayı bir kez (user_id, source, ref). Günlük tavan rank.ts tavanliMiktar() ile uygulanır.
CREATE TABLE IF NOT EXISTS xp_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('is_yayinlandi', 'oy_alindi', 'gonderildi', 'tema_katilim', 'tema_secildi', 'bildirim_yararli', 'is_kaldirildi')),
  amount INTEGER NOT NULL,
  ref TEXT NOT NULL,
  day TEXT NOT NULL,                                 -- YYYY-MM-DD (UTC)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (user_id, source, ref)
);
CREATE INDEX IF NOT EXISTS xp_events_user_day ON xp_events (user_id, source, day);

-- Rozet kataloğu (rank.ts ROZETLER ile aynı kimlikler; seed.sql doldurur) ve kazanılanlar
CREATE TABLE IF NOT EXISTS badges (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  condition TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_badges (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  badge_id TEXT NOT NULL REFERENCES badges (id),
  earned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, badge_id)
);

CREATE TABLE IF NOT EXISTS profile_settings (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  avatar TEXT NOT NULL,                              -- 64 karakter '0'-'3'
  palette TEXT NOT NULL,                             -- JSON: ["", "mandalina", "erik", "gunes"] (site belirteçleri)
  banner TEXT NOT NULL DEFAULT 'gunes',
  title TEXT NOT NULL DEFAULT 'Yeni gelen',
  frame TEXT,
  costume TEXT,
  bio TEXT NOT NULL DEFAULT '',
  shown_badges TEXT NOT NULL DEFAULT '[]',           -- JSON, en çok 3
  showcase TEXT NOT NULL DEFAULT '[]',               -- JSON iş kimlikleri, en çok 3
  updated_at TEXT
);

-- Haftalık tema
CREATE TABLE IF NOT EXISTS themes (
  week TEXT PRIMARY KEY,                             -- 2026-W49
  word TEXT NOT NULL,
  tag_slug TEXT NOT NULL,
  pick_work_id TEXT
);

-- ---------- İşletim ----------
CREATE TABLE IF NOT EXISTS rate_counters (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- 5651 trafik kaydı: 1 yıl saklanır (cron siler). Kullanıcı silinse de kalır (yasal süre). Hash zinciri.
CREATE TABLE IF NOT EXISTS traffic_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  ip TEXT NOT NULL,
  user_id TEXT,
  action TEXT NOT NULL,
  target TEXT,
  device TEXT,
  prev_hash TEXT,
  hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS traffic_log_at ON traffic_log (at);
CREATE INDEX IF NOT EXISTS traffic_log_user ON traffic_log (user_id, at);
