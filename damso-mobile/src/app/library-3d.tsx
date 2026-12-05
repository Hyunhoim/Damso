import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { router, useIsFocused, usePreventRemove } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../AppState';
import { useBackend } from '../BackendState';
import { AlbumContent } from '../components/AlbumContent';
import { PaperPager } from '../components/PaperPager';
import { Button, Copy, Icon } from '../components/Ui';
import RoomSurface from '../components/RoomSurface';
import { storyHeading } from '../data/family';
import { storyHandwriting } from '../data/handwriting';
import { colors, fonts } from '../theme';

type Panel = 'library' | 'album';

function RoomStories() {
  const app = useApp();
  const backend = useBackend();
  const stories = backend.connected ? backend.stories : app.stories;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function loadMore() {
    setBusy(true);
    setError(false);
    try { await backend.loadMore(); } catch { setError(true); } finally { setBusy(false); }
  }

  return <PaperPager
    key={`${backend.profile?.id}:${backend.family?.family_id}`}
    count={stories.length}
    renderPage={index => {
      const story = stories[index];
      if (!story) return <Copy style={s.helper}>아직 남긴 이야기가 없어요.</Copy>;
      return <>
        <Copy style={s.meta}>{story.date.replaceAll('-', '.')} · {story.heading || storyHeading(story.author, app.role, app.parentLabel)}{story.sample ? ' · 예시' : ''}</Copy>
        <Copy accessibilityRole="header" style={s.storyTitle}>{story.title}</Copy>
        <Copy style={s.storyBody}>{story.text}</Copy>
        <Pressable accessibilityRole="button" style={({ pressed }) => [s.storyLink, pressed && s.pressed]} onPress={() => router.push({ pathname: '/story/[id]', params: { id: story.id } })}>
          <Copy style={s.storyLinkText}>이야기 자세히 보기</Copy><Icon name="arrow" size={17} />
        </Pressable>
      </>;
    }}
    tail={<>
      {backend.connected && backend.nextPage !== null && <Button secondary label={busy ? '불러오는 중…' : '이전 이야기 더 보기'} disabled={busy} onPress={() => { void loadMore(); }} />}
      {error && <Copy accessibilityRole="alert" style={s.helper}>이야기를 불러오지 못했어요. 다시 시도해주세요.</Copy>}
    </>}
  />;
}

export default function Library3D() {
  const isFocused = useIsFocused();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [resetFocus, setResetFocus] = useState(0);
  const reduceMotion = useRef(false);
  const closing = useRef(false);
  const fade = useRef(new Animated.Value(0)).current;
  const ready = useCallback(() => setStatus('ready'), []);
  const fail = useCallback(() => setStatus('error'), []);

  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(fail, 60000);
    return () => clearTimeout(timer);
  }, [attempt, status, fail]);
  useEffect(() => {
    let current = true;
    const update = (value: boolean) => { if (current) reduceMotion.current = value; };
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => update(true));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { current = false; subscription.remove(); fade.stopAnimation(); };
  }, [fade]);

  const openPanel = useCallback((value: Panel) => {
    if (closing.current) return;
    setPanel(value);
    Animated.timing(fade, {
      toValue: 1,
      delay: reduceMotion.current ? 0 : 230,
      duration: reduceMotion.current ? 0 : 300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [fade]);
  const closePanel = useCallback(() => {
    if (!panel || closing.current) return;
    closing.current = true;
    setResetFocus(value => value + 1);
    Animated.timing(fade, {
      toValue: 0,
      duration: reduceMotion.current ? 0 : 180,
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      closing.current = false;
      if (finished) setPanel(null);
    });
  }, [fade, panel]);

  usePreventRemove(panel !== null, closePanel);

  useEffect(() => {
    if (Platform.OS !== 'web' || !panel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closePanel, panel]);

  const openAlbum = useCallback(() => openPanel('album'), [openPanel]);
  const openLibrary = useCallback(() => openPanel('library'), [openPanel]);
  const back = () => { if (panel) closePanel(); else router.replace('/library'); };
  const panelTitle = panel === 'album' ? '가족 앨범' : '기억의 서재';

  const toolbar = <View style={s.toolbar}>
      <Pressable accessibilityRole="button" accessibilityLabel={panel ? '패널 닫고 3D 서재로' : '2D 서재로 돌아가기'} onPress={back} style={({ pressed }) => [s.back, pressed && s.pressed]}>
        <Icon name="back" size={20} /><Copy style={s.backText}>{panel ? '3D 서재로' : '2D 서재로'}</Copy>
      </Pressable>
      <Copy style={s.title}>기억의 서재</Copy>
  </View>;
  const floatingPanel = panel && <Animated.View
    testID="room-detail-panel"
    role="dialog"
    accessibilityLabel={panelTitle}
    accessibilityViewIsModal
    style={[s.panel, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
  >
    <View style={s.panelHeader}>
      <Copy accessibilityRole="header" style={s.panelTitle}>{panelTitle}</Copy>
      <Pressable accessibilityRole="button" accessibilityLabel={panelTitle + ' 닫기'} onPress={closePanel} style={({ pressed }) => [s.close, pressed && s.pressed]}>
        <Copy style={s.closeText}>×</Copy>
      </Pressable>
    </View>
    {panel === 'library' ? <RoomStories /> : <AlbumContent compact />}
  </Animated.View>;

  return <SafeAreaView style={s.screen}>
    {toolbar}
    <View style={s.room} testID="room-viewer">
      {status !== 'error' && <View style={s.surface} pointerEvents={panel ? 'none' : 'auto'} importantForAccessibility={panel ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={panel !== null}>
        <RoomSurface key={attempt} onReady={ready} onError={fail} onOpenAlbum={openAlbum} onOpenLibrary={openLibrary} onClosePanel={closePanel} resetFocus={resetFocus} />
      </View>}
      {status !== 'ready' && <View style={s.overlay} accessibilityLiveRegion="polite">
        {status === 'loading' ? <>
          <ActivityIndicator size="large" color={colors.green} />
          <Copy style={s.loadingTitle}>서재의 문을 열고 있어요</Copy>
        </> : <>
          <Icon name="book" size={48} />
          <Copy style={s.loadingTitle}>서재를 불러오지 못했어요</Copy>
          <Copy style={s.helper}>연결 상태를 확인하고 다시 시도해주세요.</Copy>
          <Button label="다시 불러오기" onPress={() => { setAttempt(value => value + 1); setStatus('loading'); }} style={s.retry} />
          <Button label="2D 서재로 돌아가기" secondary onPress={back} style={s.retry} />
        </>}
      </View>}
      {Platform.OS !== 'android' && floatingPanel}
    </View>
    <Copy style={s.hint}>책은 이야기로, 액자는 가족 앨범으로 이어져요.</Copy>
    {Platform.OS === 'android' && panel && <Modal visible={isFocused} transparent statusBarTranslucent navigationBarTranslucent onRequestClose={closePanel}>
      <SafeAreaView style={s.modal}>
        {toolbar}
        <View style={[s.room, s.modalRoom]}>{floatingPanel}</View>
        <Copy style={s.hint} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{' '}</Copy>
      </SafeAreaView>
    </Modal>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  modal: { flex: 1 },
  modalRoom: { backgroundColor: 'transparent' },
  toolbar: { minHeight: 72, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.surface },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 52, paddingRight: 8 },
  backText: { fontSize: 16, lineHeight: 26, color: colors.green },
  title: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 28 },
  room: { flex: 1, position: 'relative', backgroundColor: colors.paper, justifyContent: 'flex-end', alignItems: 'center' },
  surface: { ...StyleSheet.absoluteFill },
  overlay: { ...StyleSheet.absoluteFill, padding: 28, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 35, textAlign: 'center', marginTop: 12 },
  helper: { fontSize: 16, lineHeight: 26, color: colors.muted },
  hint: { fontSize: 14, lineHeight: 24, textAlign: 'center', paddingVertical: 14, paddingHorizontal: 16, color: colors.muted },
  retry: { alignSelf: 'stretch', marginTop: 8 },
  panel: { width: '91%', maxWidth: 440, height: '62%', marginBottom: 18, paddingBottom: 5, backgroundColor: '#f1e8d8', borderRadius: 13, borderWidth: 1, borderColor: '#d1c2ab', overflow: 'hidden', boxShadow: '0px 8px 26px #1e211a44' },
  panelHeader: { minHeight: 56, paddingLeft: 18, paddingRight: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  panelTitle: { fontFamily: fonts.heavy, fontSize: 22, lineHeight: 34, flex: 1 },
  close: { width: 46, height: 46, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: colors.green, fontSize: 28, lineHeight: 35 },
  pressed: { opacity: 0.65 },
  meta: { fontSize: 13, lineHeight: 21, color: colors.muted },
  storyTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 33, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: colors.line },
  storyBody: { fontFamily: storyHandwriting[0], fontSize: 24, lineHeight: 32 },
  storyLink: { alignSelf: 'flex-start', minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8 },
  storyLinkText: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 24, color: colors.green },
});
