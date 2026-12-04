export type SocialProvider = 'kakao' | 'google' | 'naver';
// Buttons shown in the app. Naver is still supported by the server and client code,
// but is hidden until the team registers a Naver app.
export const socialProviders: readonly SocialProvider[] = ['kakao', 'google'];
export const socialNames: Record<SocialProvider, string> = { kakao: '카카오', google: 'Google', naver: '네이버' };
export type SocialProof = { ticket: string; verifier: string };
export type SocialSignup = { full_name: string; role: 'parent' | 'child'; consent: true };
export type PendingSocial = { verifier: string; redirect: string; link: boolean; created: number };

export function validPending(value: unknown, now = Date.now()): value is PendingSocial {
  if (!value || typeof value !== 'object') return false;
  const item = value as PendingSocial;
  return typeof item.verifier === 'string' && /^[a-f0-9]{64}$/.test(item.verifier) && typeof item.redirect === 'string' && typeof item.link === 'boolean' && Number.isFinite(item.created) && now >= item.created && now - item.created < 15 * 60 * 1000;
}

export function callbackTicket(url: string, expected: string): string {
  const result = new URL(url); const target = new URL(expected);
  if (result.protocol !== target.protocol || result.host !== target.host || result.pathname !== target.pathname || result.hash) throw new Error('로그인 복귀 주소를 확인하지 못했어요. 다시 시작해주세요.');
  if (result.searchParams.has('error')) throw new Error(result.searchParams.get('error') === 'canceled' ? '로그인을 취소했어요. 편한 방법으로 다시 시작해주세요.' : '간편로그인을 완료하지 못했어요. 다시 시도해주세요.');
  const tickets = result.searchParams.getAll('ticket');
  if (tickets.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(tickets[0])) throw new Error('로그인 정보를 확인하지 못했어요. 다시 시작해주세요.');
  return tickets[0];
}
