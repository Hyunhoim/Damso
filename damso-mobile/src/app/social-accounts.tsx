import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBackend } from '../BackendState';
import { Button, Copy, Icon } from '../components/Ui';
import { SocialButton } from '../components/SocialButton';
import { socialNames, socialProviders, type SocialProvider } from '../data/social';
import { startSocial } from '../services/social';
import { colors, fonts } from '../theme';

type Connections = { password_enabled: boolean; providers: { provider: SocialProvider; connected: boolean; configured: boolean }[] };
export default function SocialAccounts() {
  const backend = useBackend(); const { connected } = useLocalSearchParams<{ connected?: string }>();
  const [data, setData] = useState<Connections | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [remove, setRemove] = useState<SocialProvider | null>(null);
  async function load() { setError(''); try { setData(await backend.api<Connections>('/login/social/connections')); } catch (e) { setError(e instanceof Error ? e.message : '연결 정보를 불러오지 못했어요.'); } }
  useEffect(() => { let active = true; setData(null); if (backend.connected) void backend.api<Connections>('/login/social/connections').then(value => { if (active) setData(value); }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, [backend.profile?.id, backend.connected]);
  async function link(provider: SocialProvider) { if (busy) return; setBusy(true); setError(''); try { await startSocial(provider, backend.api, true); } catch (e) { setError(e instanceof Error ? e.message : '연결하지 못했어요.'); } finally { setBusy(false); } }
  async function unlink() { if (!remove || busy) return; setBusy(true); setError(''); try { await backend.api(`/login/social/connections/${remove}`, undefined, 'DELETE'); await backend.clearSession(); router.replace('/account'); } catch (e) { setError(e instanceof Error ? e.message : '해제하지 못했어요.'); } finally { setBusy(false); } }
  return <SafeAreaView style={s.screen}><Pressable accessibilityRole="button" accessibilityLabel="설정으로 돌아가기" disabled={busy} onPress={() => router.replace('/settings')} style={s.back}><Icon name="back" /><Copy>설정</Copy></Pressable><ScrollView contentContainerStyle={s.content}>
    <Copy accessibilityRole="header" style={s.title}>간편로그인 연결</Copy><Copy style={s.hint}>지금 사용하는 담소 계정에 로그인 방법을 추가해요. 가족과 이야기는 같은 계정에 남아요.</Copy>
    {connected === 'done' && <Copy accessibilityLiveRegion="polite" style={s.success}>간편로그인을 연결했어요.</Copy>}
    {!backend.connected ? <Button label="로그인하기" onPress={() => router.replace('/account')} /> : data ? <>
      {data.password_enabled && <Copy style={s.hint}>이메일과 비밀번호로도 로그인할 수 있어요.</Copy>}
      {data.providers.filter(item => socialProviders.includes(item.provider)).map(item => <View key={item.provider} style={s.item}><Copy style={s.label}>{socialNames[item.provider]}{item.connected ? ' · 연결됨' : ''}</Copy>{item.connected ? <Button secondary label={`${socialNames[item.provider]} 연결 해제 안내`} disabled={busy} onPress={() => setRemove(item.provider)} /> : <SocialButton provider={item.provider} label={`${socialNames[item.provider]} 연결하기`} disabled={busy} onPress={() => { void link(item.provider); }} />}</View>)}
      {remove && <View style={s.confirm}><Copy style={s.hint}>{socialNames[remove]} 연결을 해제할까요? 로그인 상태를 초기화한 뒤 다른 로그인 방법으로 다시 들어와야 해요.</Copy><Button secondary label="확인 · 연결 해제하기" disabled={busy} onPress={() => { void unlink(); }} /><Button secondary label="취소" disabled={busy} onPress={() => setRemove(null)} /></View>}
    </> : !error && <Copy style={s.hint}>연결 정보를 불러오고 있어요.</Copy>}
    {!!error && <><Copy accessibilityRole="alert" style={s.error}>{error}</Copy>{!data && backend.connected && <Button secondary label="다시 불러오기" onPress={() => { void load(); }} />}</>}
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.surface }, back: { minHeight: 64, flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 24 }, content: { padding: 28, gap: 24 }, title: { fontFamily: fonts.heavy, fontSize: 29, lineHeight: 44 }, hint: { color: colors.muted, fontSize: 16, lineHeight: 27 }, success: { color: colors.green, fontSize: 17 }, item: { gap: 12, paddingVertical: 16, borderTopWidth: 1, borderTopColor: colors.line }, label: { fontFamily: fonts.bold, fontSize: 18 }, confirm: { gap: 16, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.line }, error: { color: colors.error, fontSize: 16, lineHeight: 27 } });
