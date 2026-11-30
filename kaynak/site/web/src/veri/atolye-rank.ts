// Rank kuralları sitede: sayılar sunucudaki tek kaynaktan (site/sunucu/src/rank.ts) gelir, burada yalnız anlatım var.
export {
  XP_KURALLARI, SEVIYELER, ROZETLER, KOZMETIKLER, SINIRLAR, XP_ICIN_HESAP_YASI_SAAT, VITRIN_ROZET, VITRIN_IS,
  seviyeBul, kozmetikAcikMi,
} from '../../../sunucu/src/rank';
export type { Seviye, Kozmetik, KozmetikTur } from '../../../sunucu/src/rank';

export const KOZMETIK_TUR_AD = {
  serit: 'Profil şeridi',
  cerceve: 'Avatar çerçevesi',
  kostum: 'Pıtır kostümü',
  unvan: 'Unvan',
} as const;
