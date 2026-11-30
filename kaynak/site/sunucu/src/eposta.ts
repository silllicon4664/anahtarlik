// E-posta gönderimi (giriş kodu, acil yönetim uyarısı). Sağlayıcı: Resend (RESEND_ANAHTAR).
// Anahtar yoksa: geliştirmede günlüğe yazar, canlıda hata verir (e-posta girişi kapalı kalır).
import type { Env } from './ortam';
import { hata } from './yardimci';

export async function epostaGonder(env: Env, kime: string, konu: string, metin: string): Promise<void> {
  if (!env.RESEND_ANAHTAR) {
    if (env.ORTAM === 'gelistirme') {
      console.log(`[eposta] ${kime} | ${konu}\n${metin}`);
      return;
    }
    throw hata(503, 'eposta', 'E-postayla giriş şu an kapalı. GitHub ya da Google ile gir.');
  }
  const y = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_ANAHTAR}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EPOSTA_KIMDEN ?? 'Kıpır Atölye <atolye@kipir.app>', to: [kime], subject: konu, text: metin }),
  });
  if (!y.ok) throw hata(502, 'eposta', 'E-posta gönderilemedi, biraz sonra yeniden dene.');
}

/** Yöneticiye acil uyarı; gönderilemezse günlüğe düşer ama isteği bozmaz */
export async function yoneticiyeUyar(env: Env, konu: string, metin: string): Promise<void> {
  if (!env.YONETIM_EPOSTA) {
    console.warn(`[uyari] ${konu}: ${metin}`);
    return;
  }
  try {
    await epostaGonder(env, env.YONETIM_EPOSTA, konu, metin);
  } catch (e) {
    console.error('[uyari gonderilemedi]', konu, e);
  }
}
