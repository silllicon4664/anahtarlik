// Worker ortamı: bağlamalar (wrangler.toml) ve gizli değerler (wrangler secret put ...).

export interface Env {
  DB: D1Database;
  /** Özel R2 kovası: herkese açık erişim KAPALI. Dosyalar yalnız Worker üzerinden sunulur. */
  DOSYALAR: R2Bucket;

  /** Sitenin kökeni, ör. https://kipir.app (CORS ve dönüş adresleri bununla sınırlı) */
  SITE_ADRESI: string;
  /** API'nin kökeni, ör. https://api.kipir.app (OAuth dönüş adresi ve yükleme adresi) */
  API_ADRESI: string;
  /** Oturum çerezinin alanı, ör. kipir.app (site ile API aynı kayıtlı alan adında olmalı) */
  CEREZ_ALANI?: string;
  ORTAM?: 'gelistirme' | 'canli';

  /** Yöneticiler: doğrulanmış e-postası bu listede (virgülle) olan kişi girişte yönetici olur. Ör. "ben@ornek.com" */
  YONETICI_EPOSTA?: string;
  /** Yükleme kimlere açık: "yonetici" (varsayılan, şimdilik yalnız kurucu) ya da "herkes". */
  YUKLEME?: 'yonetici' | 'herkes';

  // Gizli değerler
  /** HMAC anahtarı: oturum, OAuth durumu, yükleme imzası, e-posta kodu özeti. En az 32 rastgele bayt. */
  OTURUM_GIZLI: string;
  GITHUB_ID?: string;
  GITHUB_GIZLI?: string;
  GOOGLE_ID?: string;
  GOOGLE_GIZLI?: string;
  /** Sightengine (otomatik tarama). Yoksa tarama atlanır, her iş insan incelemesine düşer. */
  SIGHTENGINE_KULLANICI?: string;
  SIGHTENGINE_GIZLI?: string;
  /** Resend (e-posta kodu). Yoksa geliştirmede kod günlüğe yazılır, canlıda e-posta girişi kapalı. */
  RESEND_ANAHTAR?: string;
  EPOSTA_KIMDEN?: string;
  /** Yönetim uçları için Cloudflare Access: takım alan adı (ör. kipir.cloudflareaccess.com) ve uygulama AUD etiketi */
  ACCESS_TAKIM?: string;
  ACCESS_AUD?: string;
  /** Acil uyarıların (çocuk istismarı şüphesi, resmî karar) gideceği adres */
  YONETIM_EPOSTA?: string;
}

export type Rol = 'uye' | 'yonetici' | 'resmi';

export interface Kullanici {
  id: string;
  handle: string;
  display_name: string;
  email: string | null;
  email_verified: number;
  role: Rol;
  official: number;
  founder: number;
  xp: number;
  banned: number;
  upload_blocked_until: string | null;
  report_blocked_until: string | null;
  created_at: string;
}

export interface Baglam {
  req: Request;
  env: Env;
  ctx: ExecutionContext;
  url: URL;
  p: Record<string, string>;
  ip: string;
  /** Oturumdaki kullanıcı (yoksa null); ilk çağrıda D1'den okunur */
  ben: () => Promise<Kullanici | null>;
}
