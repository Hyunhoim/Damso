import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { callbackTicket, validPending, type PendingSocial, type SocialProvider } from '../data/social';

const key = 'damso.social.pending.v1';
let finishing = false;
type Request = <T>(path: string, body: unknown) => Promise<T>;
async function store(value: PendingSocial | null) {
  if (Platform.OS === 'web') { if (value) sessionStorage.setItem(key, JSON.stringify(value)); else sessionStorage.removeItem(key); }
  else if (value) await SecureStore.setItemAsync(key, JSON.stringify(value));
  else await SecureStore.deleteItemAsync(key);
}
export const clearSocial = () => store(null);
export async function pendingSocial(): Promise<PendingSocial> {
  finishing = true;
  const raw = Platform.OS === 'web' ? sessionStorage.getItem(key) : await SecureStore.getItemAsync(key);
  let value: unknown;
  try { value = JSON.parse(raw || 'null'); } catch { value = null; }
  if (!validPending(value)) { await clearSocial(); throw new Error('로그인을 시작한 기기에서 다시 시도해주세요.'); }
  return value;
}
export async function startSocial(provider: SocialProvider, request: Request, link = false) {
  finishing = false;
  const redirect = Platform.OS === 'web' ? window.location.origin + '/auth/callback' : 'damso://auth/callback';
  const bytes = await Crypto.getRandomBytesAsync(32);
  const verifier = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const code_challenge = digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const result = await request<{ authorization_url: string }>(`/login/social/${provider}/${link ? 'link/' : ''}start`, { redirect_uri: redirect, code_challenge });
  const authorization = new URL(result.authorization_url);
  const hosts = { kakao: 'kauth.kakao.com', google: 'accounts.google.com', naver: 'nid.naver.com' };
  if (authorization.protocol !== 'https:' || authorization.hostname !== hosts[provider] || authorization.username || authorization.password || authorization.port) throw new Error('인증 서비스 주소를 확인하지 못했어요.');
  await store({ verifier, redirect, link, created: Date.now() });
  if (Platform.OS === 'web') { window.location.assign(authorization.href); return; }
  const response = await WebBrowser.openAuthSessionAsync(authorization.href, redirect);
  if (finishing) return;
  if (response.type !== 'success') { await clearSocial(); throw new Error('로그인을 취소했어요.'); }
  try {
    const ticket = callbackTicket(response.url, redirect);
    // The callback route also works if the OS restores the app after a cold start.
    router.replace({ pathname: '/auth/callback', params: { ticket } });
  } catch (error) { await clearSocial(); throw error; }
}
