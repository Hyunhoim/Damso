import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useBackend } from '../BackendState';
import { ApiError } from '../api/client';
import { Button, Copy, Icon } from './Ui';
import { colors, fonts } from '../theme';
import { audioTime } from '../data/audio';

type Speech = { status: 'none' | 'queued' | 'running' | 'ready' | 'failed' | 'stale'; synthetic: boolean; duration_seconds: number | null; content_url: string | null; share_voice?: boolean; error_code?: string | null };
type Source = { uri: string; headers?: Record<string, string> };

type StoryVoiceProps = {
  answerId: string;
  own: boolean;
  renderQuestion: (voiceButton: ReactNode) => ReactNode;
};

export function StoryVoice({ answerId, own, renderQuestion }: StoryVoiceProps) {
  const backend = useBackend();
  const [expanded, setExpanded] = useState(false);
  const [speech, setSpeech] = useState<Speech | null>(null);
  const [registered, setRegistered] = useState<boolean | 'loading' | 'error'>('loading');
  const [confirmRegistration, setConfirmRegistration] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const path = `/library/${answerId}/speech`;
  useFocusEffect(useCallback(() => {
    let active = true; setSpeech(null); setHidden(false); setError('');
    setRegistered('loading');
    if (!backend.connected) return;
    void backend.api<Speech>(path).then(value => { if (active) setSpeech(value); }).catch(e => {
      if (!active) return;
      if (e instanceof ApiError && e.status === 404) setHidden(true); else setError('목소리 정보를 불러오지 못했어요.');
    });
    if (own) void backend.api<{ registered: boolean }>('/voice').then(value => { if (active) setRegistered(value.registered); }).catch(() => { if (active) setRegistered('error'); });
    return () => { active = false; };
  }, [answerId, own, backend.profile?.id, backend.connected, backend.api, path, attempt]));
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
  const [source, setSource] = useState<Source | null>(null);
  const [playError, setPlayError] = useState('');
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    let active = true; let blob = '';
    setSource(null); setPlayError('');
    if (speech?.status !== 'ready') return;
    void backend.speechSource(answerId).then(value => {
      if (Platform.OS === 'web') blob = value.uri;
      if (active) setSource(value);
      else if (blob) URL.revokeObjectURL(blob);
    }).catch(() => { if (active) setPlayError('목소리를 불러오지 못했어요. 다시 시도해주세요.'); });
    return () => { active = false; if (blob) URL.revokeObjectURL(blob); };
  }, [answerId, backend.speechSource, speech?.status, attempt]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') player.pause(); });
    return () => subscription.remove();
  }, [player]);
  useFocusEffect(useCallback(() => () => player.pause(), [player]));
  async function toggle() {
    try {
      setPlayError('');
      if (status.playing) { player.pause(); return; }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: false });
      if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1)) await player.seekTo(0);
      player.play();
    } catch { setPlayError('목소리를 재생하지 못했어요. 다시 시도해주세요.'); }
  }
  const ready = speech?.status === 'ready';
  const unavailable = hidden || (!own && !!speech && !ready);
  const failed = !!playError || !!status.error;
  const label = ready && status.playing ? '답변 일시정지' : '답변 목소리로 듣기';
  const needsVoice = !backend.connected || (own && !ready && registered === false);
  function listen() {
    if (needsVoice) {
      setExpanded(false);
      setConfirmRegistration(true);
      return;
    }
    setExpanded(true);
    if (ready && failed) setAttempt(value => value + 1);
    else if (ready && status.isLoaded) void toggle();
  }
  const checkingVoice = own && !ready && registered === 'loading';
  const loading = backend.connected && !unavailable && !error && (checkingVoice || !speech || (ready && !failed && !status.isLoaded));
  return <>
    {renderQuestion(<Pressable accessibilityRole="button" accessibilityLabel={label}
      disabled={loading} accessibilityState={{ disabled: loading, busy: loading }}
      onPress={listen} style={({ pressed }) => [s.voiceButton, pressed && { backgroundColor: colors.sage }, loading && { opacity: 0.5 }]}>
      <Icon name={ready && status.playing ? 'pause' : 'speaker'} size={23} />
    </Pressable>)}
    <Modal visible={confirmRegistration} transparent accessibilityLabel="목소리 등록 확인"
      onRequestClose={() => setConfirmRegistration(false)}>
      <View style={s.overlay}>
        <View style={s.dialog} accessibilityViewIsModal>
          <Copy accessibilityRole="header" style={s.heading}>내 목소리를 등록할까요?</Copy>
          <Copy style={s.hint}>{backend.connected ? '목소리를 등록하면 내가 남긴 답변을 내 목소리로 들을 수 있어요.' : '로그인하고 목소리를 등록하면 내가 남긴 답변을 내 목소리로 들을 수 있어요.'}</Copy>
          <Button label="등록하기" onPress={() => { setConfirmRegistration(false); router.push('/voice'); }} />
          <Button secondary label="나중에" onPress={() => setConfirmRegistration(false)} />
        </View>
      </View>
    </Modal>
    {expanded && <View style={s.section}>
    <View style={s.switchRow}><Copy accessibilityRole="header" style={[s.heading, { flex: 1 }]}>{own ? '내 목소리로 듣기' : '작성자 목소리로 듣기'}</Copy>
      <Pressable accessibilityRole="button" accessibilityLabel="음성 안내 닫기" style={s.voiceButton} onPress={() => setExpanded(false)}><Icon name="close" size={20} /></Pressable>
    </View>
    {!backend.connected ? <Copy style={s.hint}>로그인하면 서재에 남긴 답변을 등록한 목소리로 들을 수 있어요.</Copy>
      : unavailable ? <Copy style={s.hint}>이 이야기에는 들을 수 있는 음성이 아직 없어요.</Copy> : <>
    {ready && <>
      <Copy style={s.time}>{audioTime(status.currentTime)} / {audioTime(status.duration)}</Copy>
      <Copy style={s.hint}>등록한 목소리로 AI가 읽어 주는 답변이에요.</Copy>
      {failed && <><Copy accessibilityRole="alert" style={s.error}>{playError || '목소리를 재생하지 못했어요.'}</Copy><Button secondary label="다시 불러오기" onPress={() => setAttempt(value => value + 1)} /></>}
    </>}
    {own && speech && <>
      {!ready && registered === 'error' && <><Copy accessibilityRole="alert" style={s.error}>목소리 등록 여부를 확인하지 못했어요.</Copy><Button secondary label="다시 확인하기" onPress={() => setAttempt(value => value + 1)} /></>}
      {speech.status === 'none' && registered === true && <Button secondary label={busy ? '요청하는 중…' : '내 목소리로 만들기'} disabled={busy} onPress={() => { void run(() => backend.api<Speech>(path, {})); }} />}
      {waiting && <Copy accessibilityLiveRegion="polite" style={s.hint}>목소리를 만들고 있어요. 몇 분 걸릴 수 있어요. 화면을 나갔다 와도 계속 진행돼요.</Copy>}
      {registered === true && (speech.status === 'failed' || speech.status === 'stale') && <><Copy style={s.hint}>{speech.status === 'stale' ? '이야기가 바뀌어 다시 만들어야 해요.' : speech.error_code === 'NO_VOICE_PROFILE' ? '등록된 목소리가 없어요. 목소리를 먼저 등록해주세요.' : '목소리를 만들지 못했어요.'}</Copy><Button secondary label={busy ? '요청하는 중…' : '다시 만들기'} disabled={busy} onPress={() => { void run(() => backend.api<Speech>(path, {})); }} /></>}
      {speech.status === 'ready' && <View style={s.sharing}>
        <View style={s.switchRow}><Copy style={s.switchLabel}>가족도 내 목소리로 듣기</Copy><Switch accessibilityLabel="가족에게 합성한 내 목소리 공유" disabled={busy} value={!!speech.share_voice} onValueChange={value => { void run(async () => { await backend.api(`/answers/${answerId}/sharing`, { share_voice: value }, 'PATCH'); return backend.api<Speech>(path); }); }} trackColor={{ true: colors.green }} /></View>
        <Button secondary label="합성한 목소리 삭제" disabled={busy} onPress={() => { void run(() => backend.api<Speech>(path, undefined, 'DELETE')); }} />
      </View>}
    </>}
    {!!error && <><Copy accessibilityRole="alert" style={s.error}>{error}</Copy>{!speech && <Button secondary label="다시 불러오기" onPress={() => setAttempt(value => value + 1)} />}</>}
    </>}
    </View>}
  </>;
}
const s = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#35323859' },
  dialog: { width: '100%', maxWidth: 400, padding: 24, gap: 14, borderRadius: 20, backgroundColor: colors.surface },
  section: { borderTopColor: colors.line, borderTopWidth: 1, paddingVertical: 22, gap: 14 }, heading: { fontFamily: fonts.bold, fontSize: 18 },
  hint: { fontSize: 15, lineHeight: 25, color: colors.muted }, voiceButton: { minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }, time: { fontSize: 15, lineHeight: 24, color: colors.green },
  sharing: { gap: 12, borderTopColor: colors.line, borderTopWidth: 1, paddingTop: 16 }, switchRow: { flexDirection: 'row', gap: 16, alignItems: 'center', minHeight: 48 }, switchLabel: { flex: 1, fontSize: 16 }, error: { color: colors.error, fontSize: 16 },
});
