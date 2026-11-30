import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBackend } from '../../BackendState';
import { useApp } from '../../AppState';
import { Button, Copy, Field } from '../../components/Ui';
import { callbackTicket, socialNames, type SocialProof, type SocialProvider } from '../../data/social';
import { clearSocial, pendingSocial } from '../../services/social';
import { colors, fonts } from '../../theme';

export default function SocialCallback() {
  const params = useLocalSearchParams<{ ticket?: string; error?: string }>();
  const backend = useBackend(); const app = useApp();
  const [proof, setProof] = useState<SocialProof | null>(null);
  const [provider, setProvider] = useState<SocialProvider | null>(null);
  const [name, setName] = useState(''); const [role, setRole] = useState<'parent' | 'child'>(app.role);
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(true); const [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (!backend.ready || started.current) return;
    started.current = true; let active = true;
    void (async () => {
      const pending = await pendingSocial();
      if (backend.connected && !pending.link) { await clearSocial(); if (active) router.replace('/family'); return; }
      if (typeof params.ticket !== 'string' && typeof params.error !== 'string') throw new Error('로그인 정보를 확인하지 못했어요.');
      const query = new URLSearchParams();
      if (typeof params.ticket === 'string') query.set('ticket', params.ticket);
      if (typeof params.error === 'string') query.set('error', params.error);
      const ticket = callbackTicket(pending.redirect + '?' + query, pending.redirect);
      const next = { ticket, verifier: pending.verifier };
      if (pending.link) {
        await backend.api('/login/social/link/exchange', next);
        if (active) { await clearSocial(); router.replace({ pathname: '/social-accounts', params: { connected: 'done' } }); }
        return;
      }
      const result = await backend.connectSocial(next);
      if (!active) return;
      if (result.status === 'authenticated') { await clearSocial(); router.replace('/family'); }
      else { setProof(next); setProvider(result.provider); setName(result.name); }
    })().catch(e => { if (active) setError(e instanceof Error ? e.message : '로그인하지 못했어요.'); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; started.current = false; };
  }, [backend.ready, params.ticket, params.error]);
  async function signup() {
    if (!proof || busy || !consent || !name.trim()) return;
    setBusy(true); setError('');
    try { await backend.connectSocial(proof, { full_name: name.trim(), role, consent: true }); await clearSocial(); router.replace('/family'); }
    catch (e) { setError(e instanceof Error ? e.message : '가입하지 못했어요.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={s.screen}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <Copy style={s.brand}>담소</Copy><Copy accessibilityRole="header" style={s.title}>{proof ? '처음 만나 반가워요.' : '이어서 만나고 있어요.'}</Copy>
    {busy && <ActivityIndicator color={colors.green} accessibilityLabel="로그인을 확인하는 중" />}
    {proof && <><Copy style={s.hint}>{provider ? socialNames[provider] : '간편로그인'} 인증을 마쳤어요. 가족에게 보일 이름과 역할을 확인해주세요.</Copy>
      <Field label="가족에게 보일 이름" value={name} onChangeText={setName} maxLength={50} editable={!busy} autoComplete="name" />
      <Copy style={s.label}>어떤 역할로 시작할까요?</Copy><View style={s.roles}>{(['parent', 'child'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value === 'parent' ? '부모예요' : '자녀예요'} accessibilityState={{ checked: role === value }} disabled={busy} onPress={() => setRole(value)} style={[s.role, role === value && s.selected]}><Copy style={s.roleText}>{value === 'parent' ? '부모예요' : '자녀예요'}</Copy></Pressable>)}</View>
      <Copy style={s.hint}>로그인 계정 식별정보와 이름, 제공된 경우 인증된 이메일을 담소 계정 생성·관리에 사용해요. 탈퇴하면 계정과 연결정보를 삭제해요.</Copy>
      <View style={s.consent}><Switch accessibilityLabel="계정 생성에 필요한 정보 이용에 동의" value={consent} onValueChange={setConsent} disabled={busy} trackColor={{ true: colors.green }} /><Copy style={s.consentText}>계정 생성에 필요한 정보 이용에 동의해요.</Copy></View>
      <Button label={busy ? '가입하고 있어요…' : '동의하고 가족 연결하기'} disabled={busy || !name.trim() || !consent} onPress={() => { void signup(); }} />
    </>}
    {!!error && <Copy accessibilityRole="alert" style={s.error}>{error}</Copy>}
    {!busy && <Button secondary label={backend.connected ? '계정 설정으로 돌아가기' : '다른 방법으로 시작하기'} onPress={() => { void clearSocial().then(() => router.replace(backend.connected ? '/social-accounts' : '/account')); }} />}
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.surface }, content: { padding: 28, paddingTop: 42, gap: 24 }, brand: { fontFamily: fonts.brand, fontSize: 44, color: colors.green }, title: { fontFamily: fonts.heavy, fontSize: 29, lineHeight: 44 }, hint: { color: colors.muted, fontSize: 16, lineHeight: 27 }, label: { fontFamily: fonts.bold, fontSize: 17 }, roles: { flexDirection: 'row', gap: 12 }, role: { flex: 1, minHeight: 64, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 12 }, selected: { backgroundColor: colors.sage, borderColor: colors.green }, roleText: { fontFamily: fonts.bold, fontSize: 18 }, consent: { flexDirection: 'row', alignItems: 'center', gap: 14 }, consentText: { flex: 1, fontSize: 16, lineHeight: 27 }, error: { color: colors.error, fontSize: 16, lineHeight: 27 } });
