import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBackend, type Draft } from '../BackendState';
import { Button, Copy, Icon } from '../components/Ui';
import { colors, fonts } from '../theme';

export default function Drafts() {
  const backend = useBackend();
  const [items, setItems] = useState<Draft[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  async function load(skip = 0) {
    setBusy(true); setError('');
    try { const data = await backend.api<Draft[]>(`/answers/drafts?limit=30&skip=${skip}`); setItems(all => skip === 0 ? data : [...all, ...data]); setMore(data.length === 30); }
    catch (e) { setError(e instanceof Error ? e.message : '작성 중인 이야기를 불러오지 못했어요.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { let active = true; setItems([]); setMore(false); if (backend.connected) { setBusy(true); void backend.api<Draft[]>('/answers/drafts?limit=30').then(data => { if (active) { setItems(data); setMore(data.length === 30); } }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setBusy(false); }); } return () => { active = false; }; }, [backend.profile?.id]);
  return <SafeAreaView style={s.screen}><Pressable accessibilityRole="button" accessibilityLabel="서재로 돌아가기" onPress={() => router.replace('/library')} style={s.back}><Icon name="back" /><Copy>기억의 서재</Copy></Pressable><ScrollView contentContainerStyle={s.content}>
    <Copy accessibilityRole="header" style={s.title}>작성 중인 이야기</Copy><Copy style={s.hint}>아직 가족에게 공개하지 않은 이야기예요. 정리를 이어가거나 삭제할 수 있어요.</Copy>
    {!backend.connected ? <Button label="로그인하기" onPress={() => router.push('/account')} /> : <>
      <Button secondary label={busy ? '불러오는 중…' : '다시 불러오기'} disabled={busy} onPress={() => { void load(); }} />
      {!busy && !items.length && !error && <Copy>작성 중인 이야기가 없어요.</Copy>}
      {items.map(item => <View key={item.id} style={s.item}><Copy style={s.question}>{item.question}</Copy><Copy numberOfLines={3} style={s.hint}>{item.summary_draft || item.original_text || item.transcript || '녹음한 이야기를 보관하고 있어요.'}</Copy>
        {item.family_id === backend.family?.family_id && backend.family?.status === 'connected' ? <Button label="이어서 작성하기" disabled={busy} onPress={() => router.replace({ pathname: '/', params: { draftId: item.id } })} /> : <Copy style={s.hint}>이전 가족 연결에서 작성한 기록이에요. 새 가족에게 공개하지 않아요.</Copy>}
        {deleting === item.id ? <><Copy style={s.hint}>이 초안을 삭제할까요? 삭제하면 되돌릴 수 없어요.</Copy><Button secondary label="확인 · 초안 삭제" disabled={busy} onPress={() => { setBusy(true); void backend.api(`/answers/${item.id}`, undefined, 'DELETE').then(() => { setItems(all => all.filter(value => value.id !== item.id)); setDeleting(null); }).catch(e => setError(e.message)).finally(() => setBusy(false)); }} /><Button secondary label="취소" disabled={busy} onPress={() => setDeleting(null)} /></> : <Button secondary label="초안 삭제 안내" disabled={busy} onPress={() => setDeleting(item.id)} />}
      </View>)}
      {more && <Button secondary label="이전 초안 더 보기" disabled={busy} onPress={() => { void load(items.length); }} />}
    </>}{!!error && <Copy accessibilityRole="alert" style={s.error}>{error}</Copy>}
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.surface }, back: { minHeight: 64, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', gap: 8 }, content: { padding: 28, gap: 22 }, title: { fontFamily: fonts.heavy, fontSize: 30, lineHeight: 45 }, hint: { color: colors.muted, fontSize: 16, lineHeight: 27 }, item: { paddingVertical: 24, gap: 16, borderBottomWidth: 1, borderBottomColor: colors.line }, question: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 32 }, error: { color: colors.error, fontSize: 16 } });
