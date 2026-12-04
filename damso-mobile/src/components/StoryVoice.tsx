import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useBackend } from '../BackendState';
import { ApiError } from '../api/client';
import { Button, Copy } from './Ui';
import { colors, fonts } from '../theme';
import { audioTime } from '../data/audio';

type Speech = { status: 'none' | 'queued' | 'running' | 'ready' | 'failed' | 'stale'; synthetic: boolean; duration_seconds: number | null; content_url: string | null; share_voice?: boolean; error_code?: string | null };
type Source = { uri: string; headers?: Record<string, string> };

function SpeechPlayer({ answerId, onRetry }: { answerId: string; onRetry: () => void }) {
  const backend = useBackend();
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState('');
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    let active = true; let blob = '';
    setSource(null); setError('');
    void backend.speechSource(answerId).then(value => {
      if (Platform.OS === 'web') blob = value.uri;
      if (active) setSource(value);
      else if (blob) URL.revokeObjectURL(blob);
    }).catch(() => { if (active) setError('목소리를 불러오지 못했어요. 다시 시도해주세요.'); });
    return () => { active = false; if (blob) URL.revokeObjectURL(blob); };
  }, [answerId, backend.speechSource]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') player.pause(); });
    return () => subscription.remove();
  }, [player]);
  async function toggle() {
    try {
      setError('');
      if (status.playing) { player.pause(); return; }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: false });
      if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1)) await player.seekTo(0);
      player.play();
    } catch { setError('목소리를 재생하지 못했어요. 다시 시도해주세요.'); }
  }
  const failed = !!error || !!status.error;
  return <View style={s.player}>
    <Copy accessibilityLiveRegion="none" style={s.time}>{audioTime(status.currentTime)} / {audioTime(status.duration)}</Copy>
    {failed ? <><Copy accessibilityRole="alert" style={s.error}>{error || '목소리를 재생하지 못했어요.'}</Copy><Button secondary label="다시 불러오기" onPress={onRetry} /></> : <Button label={!status.isLoaded ? '목소리를 불러오는 중…' : status.playing ? '일시정지' : '목소리로 듣기'} disabled={!status.isLoaded} onPress={() => { void toggle(); }} />}
  </View>;
}

/** Reading of a story in its author's cloned voice. Hidden unless the viewer may hear it. */
export function StoryVoice({ answerId, own }: { answerId: string; own: boolean }) {
  const backend = useBackend();
  const [speech, setSpeech] = useState<Speech | null>(null);
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const path = `/library/${answerId}/speech`;
  useEffect(() => {
    let active = true; setSpeech(null); setHidden(false); setError('');
    if (!backend.connected) return;
    void backend.api<Speech>(path).then(value => { if (active) setSpeech(value); }).catch(e => {
      if (!active) return;
      if (e instanceof ApiError && e.status === 404) setHidden(true); else setError('목소리 정보를 불러오지 못했어요.');
    });
    if (own) void backend.api<{ registered: boolean }>('/voice').then(value => { if (active) setRegistered(value.registered); }).catch(() => { if (active) setRegistered(null); });
    return () => { active = false; };
  }, [answerId, own, backend.profile?.id, backend.connected, backend.api, attempt]);
  const waiting = speech?.status === 'queued' || speech?.status === 'running';
  useEffect(() => {
    if (!waiting) return;
    // Synthesis runs on the server and can take a few minutes; check back quietly.
    const timer = setInterval(() => { void backend.api<Speech>(path).then(setSpeech).catch(() => undefined); }, 5000);
    return () => clearInterval(timer);
  }, [waiting, path, backend.api]);
  async function run(action: () => Promise<Speech>) {
    if (busy) return;
    setBusy(true); setError('');
    try { setSpeech(await action()); }
    catch (e) { setError(e instanceof Error ? e.message : '요청을 처리하지 못했어요.'); }
    finally { setBusy(false); }
  }
  if (!backend.connected || hidden) return null;
  if (!own && speech?.status !== 'ready') return null;
  return <View style={s.section}>
    <Copy accessibilityRole="header" style={s.heading}>{own ? '내 목소리로 읽어 주기' : '작성자 목소리로 듣기'}</Copy>
    {!speech && !error && <Copy style={s.hint}>목소리 정보를 불러오는 중이에요.</Copy>}
    {speech?.status === 'ready' && <>
      <SpeechPlayer key={attempt} answerId={answerId} onRetry={() => setAttempt(value => value + 1)} />
      <Copy style={s.hint}>등록한 목소리를 바탕으로 AI가 합성한 음성이에요. 실제 녹음이 아니에요.</Copy>
    </>}
    {own && speech && <>
      {speech.status === 'none' && registered === false && <><Copy style={s.hint}>먼저 내 목소리를 등록하면 이 이야기를 내 목소리로 읽어 줄 수 있어요.</Copy><Button secondary label="내 목소리 등록하러 가기" onPress={() => router.push('/voice')} /></>}
      {speech.status === 'none' && registered !== false && <Button secondary label={busy ? '요청하는 중…' : '내 목소리로 만들기'} disabled={busy} onPress={() => { void run(() => backend.api<Speech>(path, {})); }} />}
      {waiting && <Copy accessibilityLiveRegion="polite" style={s.hint}>목소리를 만들고 있어요. 몇 분 걸릴 수 있어요. 화면을 나갔다 와도 계속 진행돼요.</Copy>}
      {(speech.status === 'failed' || speech.status === 'stale') && <><Copy style={s.hint}>{speech.status === 'stale' ? '이야기가 바뀌어 다시 만들어야 해요.' : speech.error_code === 'NO_VOICE_PROFILE' ? '등록된 목소리가 없어요. 목소리를 먼저 등록해주세요.' : '목소리를 만들지 못했어요.'}</Copy><Button secondary label={busy ? '요청하는 중…' : '다시 만들기'} disabled={busy} onPress={() => { void run(() => backend.api<Speech>(path, {})); }} /></>}
      {speech.status === 'ready' && <View style={s.sharing}>
        <View style={s.switchRow}><Copy style={s.switchLabel}>가족도 내 목소리로 듣기</Copy><Switch accessibilityLabel="가족에게 합성한 내 목소리 공유" disabled={busy} value={!!speech.share_voice} onValueChange={value => { void run(async () => { await backend.api(`/answers/${answerId}/sharing`, { share_voice: value }, 'PATCH'); return backend.api<Speech>(path); }); }} trackColor={{ true: colors.green }} /></View>
        <Button secondary label="합성한 목소리 삭제" disabled={busy} onPress={() => { void run(() => backend.api<Speech>(path, undefined, 'DELETE')); }} />
      </View>}
    </>}
    {!!error && <Copy accessibilityRole="alert" style={s.error}>{error}</Copy>}
  </View>;
}
const s = StyleSheet.create({
  section: { borderTopColor: colors.line, borderTopWidth: 1, paddingVertical: 22, gap: 14 }, heading: { fontFamily: fonts.bold, fontSize: 18 },
  hint: { fontSize: 15, lineHeight: 25, color: colors.muted }, player: { gap: 10 }, time: { fontSize: 15, lineHeight: 24, color: colors.green },
  sharing: { gap: 12, borderTopColor: colors.line, borderTopWidth: 1, paddingTop: 16 }, switchRow: { flexDirection: 'row', gap: 16, alignItems: 'center', minHeight: 48 }, switchLabel: { flex: 1, fontSize: 16 }, error: { color: colors.error, fontSize: 16 },
});
