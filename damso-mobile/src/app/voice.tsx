import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useBackend } from '../BackendState';
import { ApiError } from '../api/client';
import { Button, Copy, Icon } from '../components/Ui';
import { colors, fonts } from '../theme';

type Voice = { registered: boolean; consented_at: string | null; duration_seconds: number | null; engine: 'configured' | 'not_configured'; sample_script: string; sample_seconds: { min: number; max: number } };
const previewScript = '안녕하세요. 저는 담소에 제 목소리를 남기고 있어요. 오늘도 가족과 나눈 이야기를 차곡차곡 모아 두려고 해요. 나중에 이 목소리로 제 이야기를 다시 들을 수 있으면 좋겠어요.';

export default function VoiceSettings() {
  const backend = useBackend();
  const [voice, setVoice] = useState<Voice | null>(null);
  const [consent, setConsent] = useState(false);
  const [recordingUri, setRecordingUri] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [removing, setRemoving] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY); const recording = useAudioRecorderState(recorder);
  const limits = voice?.sample_seconds || { min: 5, max: 30 };
  const seconds = Math.floor(recording.durationMillis / 1000);
  useEffect(() => {
    let active = true; setVoice(null); setError('');
    if (backend.connected) void backend.api<Voice>('/voice').then(value => { if (active) setVoice(value); }).catch(() => { if (active) setError('목소리 정보를 불러오지 못했어요.'); });
    return () => { active = false; };
  }, [backend.profile?.id, backend.connected, backend.api]);
  // Stop by itself at the server's limit so an over-long sample is never rejected.
  useEffect(() => { if (recording.isRecording && recording.durationMillis >= limits.max * 1000 - 500) { void recorder.stop().then(() => setRecordingUri(recorder.uri || '')); } }, [recording.durationMillis, recording.isRecording, recorder, limits.max]);
  async function start() {
    setError(''); setNotice(''); setRecordingUri('');
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('마이크 사용을 허용해주세요.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync(); recorder.record();
    } catch (e) { setError(e instanceof Error ? e.message : '녹음을 시작하지 못했어요.'); }
  }
  async function stop() { try { await recorder.stop(); setRecordingUri(recorder.uri || ''); } catch { setError('녹음을 마치지 못했어요. 다시 시도해주세요.'); } }
  async function register() {
    if (busy || !consent || !recordingUri) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const form = new FormData();
      if (Platform.OS === 'web') { const blob = await (await fetch(recordingUri)).blob(); form.append('file', blob, 'voice.webm'); }
      else form.append('file', { uri: recordingUri, name: 'voice.m4a', type: 'audio/mp4' } as unknown as Blob);
      form.append('consent', 'true');
      setVoice(await backend.api<Voice>('/voice', form));
      setRecordingUri(''); setConsent(false); setNotice('내 목소리를 등록했어요. 서재의 내 이야기에서 목소리로 만들 수 있어요.');
    } catch (e) { setError(e instanceof ApiError && e.status === 422 ? `${limits.min}초에서 ${limits.max}초 사이로 또렷하게 녹음해주세요.` : e instanceof Error ? e.message : '등록하지 못했어요.'); }
    finally { setBusy(false); }
  }
  async function withdraw() {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { setVoice(await backend.api<Voice>('/voice', undefined, 'DELETE')); setRemoving(false); setNotice('등록한 목소리와 합성한 음성을 모두 삭제했어요.'); }
    catch (e) { setError(e instanceof Error ? e.message : '삭제하지 못했어요.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={s.screen}><Pressable accessibilityRole="button" accessibilityLabel="이전 화면으로 돌아가기" onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')} style={s.back}><Icon name="back" /><Copy style={s.backLabel}>돌아가기</Copy></Pressable><ScrollView contentContainerStyle={s.content}>
    <Copy accessibilityRole="header" style={s.title}>목소리 등록하기</Copy>
      <Copy accessibilityRole="header" style={s.subtitle}>{voice?.registered ? '다시 녹음해서 바꾸기' : '목소리 녹음하기'}</Copy>
      <Copy style={s.note}>조용한 곳에서 아래 문장을 평소 말투로 읽어주세요. {limits.min}초 이상, {limits.max}초가 되면 자동으로 멈춰요.{voice?.registered ? ' 새로 등록하면 이전에 합성한 음성은 지워져요.' : ''}</Copy>
      <View style={s.script}><Copy style={s.cardTitle}>예시 문장</Copy><Copy style={s.scriptText}>{voice?.sample_script || previewScript}</Copy></View>
      {recording.isRecording ? <><Copy accessibilityLiveRegion="polite" style={s.timer}>녹음 중 · {seconds}초</Copy><Button label="녹음 마치기" onPress={() => { void stop(); }} /></> : <Button label={recordingUri ? '다시 녹음하기' : '녹음 시작하기'} disabled={busy || !voice} onPress={() => { void start(); }} />}
    {!backend.connected ? <><Copy style={s.note}>로그인하면 내 목소리를 등록할 수 있어요.</Copy><Button label="로그인하기" onPress={() => router.push('/account')} /></> : !voice ? <Copy style={s.note}>{error || '불러오는 중이에요.'}</Copy> : <>
      {!!recordingUri && !recording.isRecording && <>
        <Copy style={s.note}>녹음을 마쳤어요. 동의하고 등록하면 저장돼요.</Copy>
        <View style={s.row}><Copy style={s.label}>내 목소리를 녹음해 담소 서버에 저장하고, 내 이야기의 AI 음성 합성에 쓰는 데 동의해요.</Copy><Switch accessibilityLabel="내 목소리를 음성 합성에 사용하는 데 동의" value={consent} disabled={busy} onValueChange={setConsent} trackColor={{ true: colors.green }} /></View>
        <Button label={busy ? '등록하는 중…' : '동의하고 내 목소리 등록'} disabled={busy || !consent} onPress={() => { void register(); }} />
      </>}
      <Copy style={s.note}>내 목소리를 등록하면, 내가 서재에 남긴 이야기를 AI가 내 목소리로 읽어 줘요.</Copy>
      <View style={s.card}>
        <Copy style={s.cardTitle}>등록 전에 확인해주세요</Copy>
        <Copy style={s.rule}>· 본인의 목소리만 등록할 수 있어요. 가족의 목소리를 대신 등록하지 않아요.</Copy>
        <Copy style={s.rule}>· 녹음과 합성한 음성은 담소 서버에만 보관하고 외부 서비스로 보내지 않아요.</Copy>
        <Copy style={s.rule}>· 내 이야기에만 쓰이고, 가족이 들을 수 있게 할지는 이야기마다 내가 정해요.</Copy>
        <Copy style={s.rule}>· 언제든 삭제할 수 있어요. 삭제하면 합성한 음성도 함께 지워져요.</Copy>
      </View>
      {voice.engine === 'not_configured' && <Copy style={s.note}>이 서버에는 목소리 합성 기능이 아직 준비되지 않았어요. 등록은 해 둘 수 있지만 합성은 준비된 뒤에 진행돼요.</Copy>}
      {voice.registered && <View style={s.card}>
        <Copy style={s.cardTitle}>등록된 목소리가 있어요</Copy>
        <Copy style={s.rule}>{voice.consented_at ? voice.consented_at.slice(0, 10).replaceAll('-', '.') : ''} 등록 · {Math.round(voice.duration_seconds || 0)}초</Copy>
        {!removing ? <Button secondary label="목소리 삭제 안내" disabled={busy} onPress={() => setRemoving(true)} /> : <><Copy style={s.error}>삭제하면 등록한 목소리와, 그 목소리로 만든 모든 음성이 지워지고 공유도 해제돼요.</Copy><Button label={busy ? '삭제하는 중…' : '확인 · 내 목소리 삭제'} disabled={busy} onPress={() => { void withdraw(); }} /><Button secondary label="취소" disabled={busy} onPress={() => setRemoving(false)} /></>}
      </View>}
      {!!error && <Copy accessibilityRole="alert" style={s.error}>{error}</Copy>}{!!notice && <Copy accessibilityLiveRegion="polite" style={s.note}>{notice}</Copy>}
    </>}
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface }, back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 66, paddingHorizontal: 20 }, backLabel: { fontSize: 17, color: colors.green },
  content: { padding: 28, gap: 18 }, title: { fontFamily: fonts.heavy, fontSize: 29, lineHeight: 45 }, subtitle: { fontFamily: fonts.bold, fontSize: 21, marginTop: 10 },
  note: { fontSize: 16, lineHeight: 27, color: colors.muted }, card: { gap: 10, padding: 18, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.white },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17 }, rule: { fontSize: 15, lineHeight: 25 }, script: { gap: 8, padding: 18, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  scriptText: { fontSize: 19, lineHeight: 33 }, timer: { fontSize: 18, color: colors.green, fontFamily: fonts.bold }, row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 16 }, label: { flex: 1, fontSize: 16, lineHeight: 26 },
  error: { color: colors.error, fontSize: 16, lineHeight: 27 },
});
