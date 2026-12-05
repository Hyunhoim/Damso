import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useBackend, toStory } from '../../BackendState';
import type { Story } from '../../data/stories';
import { StoryResponses } from '../../components/StoryResponses';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../AppState';
import { Button, Copy, Icon } from '../../components/Ui';
import { storyHeading } from '../../data/family';
import { StoryOriginal } from '../../components/StoryOriginal';
import { StoryPhotos } from '../../components/StoryPhotos';
import { StoryVoice } from '../../components/StoryVoice';
import { HandwritingPicker } from '../../components/HandwritingPicker';
import { storyHandwriting } from '../../data/handwriting';
import { colors, fonts } from '../../theme';

export default function StoryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { stories: previewStories, role, parentLabel } = useApp();
  const backend = useBackend(); const stories = backend.connected ? backend.stories : previewStories;
  const [handwriting, setHandwriting] = useState(0);
  const [choosingHandwriting, setChoosingHandwriting] = useState(false);
  useEffect(() => { setHandwriting(0); setChoosingHandwriting(false); }, [id]);
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  async function askMore() { if (!backend.connected) { setNotice('설정에서 서버 계정에 연결하면 내일 질문을 예약할 수 있어요.'); return; } setBusy(true); try { const result = await backend.api<{scheduled_for: string}>(`/library/${id}/follow-up`, {}); setNotice(`${result.scheduled_for.replaceAll('-', '.')}에 가족에게 이 이야기의 추가 질문을 전할게요.`); } catch (e) { setNotice(e instanceof Error ? e.message : '예약하지 못했어요.'); } finally { setBusy(false); } }
  const [serverStory, setServerStory] = useState<Story | null>(null); const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true; setServerStory(null); setLoadError('');
    if (backend.connected) void backend.api<Parameters<typeof toStory>[0]>(`/library/${id}`).then(value => { if (active) setServerStory(toStory(value)); }).catch(e => { if (active) setLoadError(e instanceof Error ? e.message : '이야기를 불러오지 못했어요.'); });
    return () => { active = false; };
  }, [id, backend.profile?.id, backend.family?.family_id, backend.api, backend.connected, attempt]);
  const story = backend.connected ? serverStory : backend.preview ? stories.find(item => item.id === id) : null;
  const own = backend.connected ? story?.authorId === backend.profile?.id : story?.author === role;
  return <SafeAreaView style={s.screen}>
    <Pressable accessibilityRole="button" accessibilityLabel="이전 화면으로 돌아가기"
      onPress={() => router.canGoBack() ? router.back() : router.replace('/library')} style={s.back}>
      <Icon name="back" /><Copy style={s.backLabel}>돌아가기</Copy>
    </Pressable>
    <ScrollView contentContainerStyle={s.content}>
      {!story ? <><Copy>{loadError || (backend.connected ? '이야기를 불러오는 중이에요.' : '이야기를 찾을 수 없어요.')}</Copy>{!!loadError && <Button secondary label="다시 불러오기" onPress={() => setAttempt(value => value + 1)} />}</> : <><Copy style={s.meta}>{story.date.replaceAll('-', '.')} · {story.heading || storyHeading(story.author, role, parentLabel)}{story.sample ? ' · 예시' : ''}</Copy><Copy accessibilityRole="header" style={s.title}>{story.title}</Copy><StoryVoice key={`voice:${backend.profile?.id}:${story.id}`} answerId={story.id} own={!!own}
        renderQuestion={voiceButton => (<View style={s.questionRow}><Copy style={s.question}>{story.question}</Copy><Pressable accessibilityRole="button" accessibilityLabel="다른 글씨체로 보기" accessibilityHint="글씨체 선택 화면을 열어요" onPress={() => setChoosingHandwriting(true)} style={({ pressed }) => [s.fontButton, pressed && { backgroundColor: colors.sage }]}><Copy style={s.fontIcon}>T</Copy></Pressable>{voiceButton}</View>)} />
        <Copy style={[s.body, { fontFamily: storyHandwriting[handwriting] }]}>{story.text}</Copy>
      <StoryOriginal key={`${backend.profile?.id}:${story.id}`} answerId={story.id} /><StoryPhotos answerId={story.id} canUpload={own} /><View style={{ gap: 16, paddingBottom: 28 }}>{!own && <><Button label={busy ? "예약 중…" : "이 이야기가 더 궁금해요"} disabled={busy} onPress={() => { void askMore(); }} /><Copy style={s.meta}>다음 날 가족에게 추가 질문을 전해요. 하루에 한 이야기만 요청할 수 있어요.</Copy>{!!notice && <Copy accessibilityLiveRegion="polite" style={s.question}>{notice}</Copy>}</>}</View><StoryResponses key={`responses:${backend.profile?.id}:${story.id}`} answerId={story.id} own={own} /><Copy style={s.end}>담소에 남긴, 우리 가족의 한 페이지</Copy></>}
    </ScrollView>
    {story && <HandwritingPicker visible={choosingHandwriting} selected={handwriting}
      onChoose={index => { setHandwriting(index); setChoosingHandwriting(false); }}
      onClose={() => setChoosingHandwriting(false)} />}
  </SafeAreaView>;
}
const s = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.surface }, back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 66, paddingHorizontal: 20 }, backLabel: { fontSize: 17, color: colors.green }, content: { padding: 28 }, meta: { fontSize: 14, lineHeight: 24, color: colors.muted }, title: { fontFamily: fonts.heavy, fontSize: 29, lineHeight: 45, marginTop: 20 }, questionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line }, question: { flex: 1, fontSize: 17, lineHeight: 29, color: colors.green, paddingVertical: 22 }, fontButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 }, fontIcon: { fontSize: 23, lineHeight: 30, color: colors.green, fontFamily: fonts.bold, textDecorationLine: 'underline' }, body: { fontSize: 26, lineHeight: 44, paddingVertical: 30 }, end: { color: colors.muted, fontSize: 14, lineHeight: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.line } });
