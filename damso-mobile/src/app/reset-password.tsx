import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBackend } from '../BackendState';
import { Button, Copy, Field, Icon } from '../components/Ui';
import { colors, fonts } from '../theme';

export default function ResetPassword() {
  const { token } = useLocalSearchParams<{ token?: string }>(); const backend = useBackend();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const [error, setError] = useState('');
  async function submit() {
    if (busy) return;
    if (token ? password.length < 8 || password !== confirm : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(token ? '8자 이상의 비밀번호와 확인란을 다시 살펴봐주세요.' : '이메일 주소를 확인해주세요.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      if (token) {
        await backend.publicRequest('/reset-password/', { token, new_password: password });
        setPassword(''); setConfirm('');
        router.replace({ pathname: '/account', params: { reset: 'done' } });
        await backend.clearSession();
      } else {
        await backend.publicRequest(`/password-recovery/${encodeURIComponent(email.trim())}`, {});
        setNotice('가입한 이메일이라면 재설정 링크를 보냈어요. 메일함과 스팸함을 확인해주세요.');
      }
    } catch (e) { setError(e instanceof Error ? e.message : '처리하지 못했어요. 잠시 후 다시 시도해주세요.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={s.screen}><Pressable accessibilityRole="button" accessibilityLabel="로그인으로 돌아가기" disabled={busy} onPress={() => router.replace('/account')} style={s.back}><Icon name="back" /><Copy>로그인</Copy></Pressable><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <Copy style={s.brand}>담소</Copy><Copy accessibilityRole="header" style={s.title}>{token ? '새 비밀번호를\n만들어주세요.' : '비밀번호를\n잊으셨나요?'}</Copy>
    <>{token ? <><Field label="새 비밀번호" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" maxLength={128} editable={!busy} /><Field label="새 비밀번호 확인" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" maxLength={128} editable={!busy} /></> : <><Copy style={s.hint}>가입할 때 사용한 이메일로 비밀번호 재설정 링크를 보내드려요.</Copy><Field label="이메일" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" maxLength={255} editable={!busy} /></>}
      <Button label={busy ? '처리하고 있어요…' : token ? '새 비밀번호 저장하기' : '재설정 메일 받기'} disabled={busy} onPress={() => { void submit(); }} />
    </>
    {!!notice && <Copy accessibilityLiveRegion="polite" style={s.hint}>{notice}</Copy>}{!!error && <Copy accessibilityRole="alert" style={s.error}>{error}</Copy>}
    <Button secondary label="로그인으로 돌아가기" disabled={busy} onPress={() => router.replace('/account')} />
    {token && <Button secondary label="재설정 메일 다시 받기" disabled={busy} onPress={() => { router.setParams({ token: undefined }); setError(''); setPassword(''); setConfirm(''); }} />}
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.surface }, back: { minHeight: 64, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', gap: 8 }, content: { padding: 28, gap: 22 }, brand: { fontFamily: fonts.brand, fontSize: 44, color: colors.green }, title: { fontFamily: fonts.heavy, fontSize: 30, lineHeight: 45 }, hint: { color: colors.muted, fontSize: 17, lineHeight: 28 }, error: { color: colors.error, fontSize: 16, lineHeight: 27 } });
