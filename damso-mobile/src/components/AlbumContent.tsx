import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useBackend } from '../BackendState';
import { storyHandwriting } from '../data/handwriting';
import { PaperPager } from './PaperPager';
import { Button, Copy } from './Ui';
import { PhotoViewer, PrivatePhoto, type Photo } from './StoryPhotos';
import { colors, fonts } from '../theme';

export function AlbumContent({ compact = false }: { compact?: boolean }) {
  const backend = useBackend(); const [photos, setPhotos] = useState<Photo[]>([]); const [next, setNext] = useState<number | null>(0);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [selected, setSelected] = useState<Photo | null>(null);
  const generation = useRef(0);
  async function load(skip: number) {
    const version = generation.current;
    setBusy(true); setError('');
    try { const result = await backend.api<{data: Photo[]; next_skip: number | null}>(`/photos/album?skip=${skip}`); if (version !== generation.current) return; setPhotos(items => skip === 0 ? result.data : [...items, ...result.data]); setNext(result.next_skip); }
    catch { if (version === generation.current) setError('앨범을 불러오지 못했어요. 다시 시도해주세요.'); }
    finally { if (version === generation.current) setBusy(false); }
  }
  useEffect(() => { generation.current += 1; setPhotos([]); setSelected(null); setNext(0); setBusy(false); setError(''); if (backend.connected) void load(0); return () => { generation.current += 1; }; }, [backend.connected, backend.profile?.id, backend.family?.family_id]);

  const empty = !backend.connected ? '가족 계정으로 로그인하면 사진을 볼 수 있어요.'
    : busy ? '사진을 불러오는 중이에요.'
    : error ? '' : '아직 사진이 없어요. 서재에서 내 이야기를 열고 관련 사진을 등록해주세요.';
  const more = backend.connected && <>
    {next !== null && <Button secondary label={busy ? '사진을 불러오는 중…' : '사진 더 보기'} disabled={busy} onPress={() => { void load(next); }} />}
    {!!error && <Copy accessibilityRole="alert" style={s.error}>{error}</Copy>}
  </>;

  if (compact) return <>
    <PaperPager
      key={`${backend.profile?.id}:${backend.family?.family_id}`}
      count={photos.length}
      renderPage={index => {
        const photo = photos[index];
        if (!photo) return !!empty && <Copy style={s.hint}>{empty}</Copy>;
        const story = backend.stories.find(item => item.id === photo.answer_id);
        const date = photo.created_at && new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(photo.created_at));
        return <>
          <Pressable accessibilityRole="button" accessibilityLabel="앨범 사진 크게 보기" onPress={() => setSelected(photo)} style={({ pressed }) => [s.print, pressed && s.pressed]}>
            <PrivatePhoto key={photo.id} photo={photo} albumPage />
            <View pointerEvents="none" style={[s.tape, s.topTape]} />
            <View pointerEvents="none" style={[s.tape, s.bottomTape]} />
          </Pressable>
          <View style={s.caption}>
            <Copy style={s.captionText}>{story?.title || '이야기와 함께 남긴 사진'}</Copy>
            {!!date && <Copy style={s.date}>{date}</Copy>}
          </View>
        </>;
      }}
      tail={more}
    />
    <PhotoViewer photo={selected} onClose={() => setSelected(null)} />
  </>;

  return <>
    <ScrollView contentContainerStyle={s.content}>
      <Copy accessibilityRole="header" style={s.title}>가족 앨범</Copy>
      <Copy style={s.hint}>이야기와 함께 남긴 사진을 모았어요.</Copy>
      {!photos.length && !busy && !!empty && <Copy>{empty}</Copy>}
      <View style={s.grid}>{photos.map(photo => <Pressable key={photo.id} accessibilityRole="button" accessibilityLabel="앨범 사진 크게 보기" style={({ pressed }) => [s.cell, pressed && s.pressed]} onPress={() => setSelected(photo)}><PrivatePhoto photo={photo} /></Pressable>)}</View>
      {more}
    </ScrollView><PhotoViewer photo={selected} onClose={() => setSelected(null)} /></>;
}
const s = StyleSheet.create({
  content: { padding: 26, gap: 24 }, title: { fontFamily: fonts.heavy, fontSize: 30, lineHeight: 44 },
  hint: { color: colors.muted, fontSize: 17 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  cell: { width: '47%' }, error: { color: colors.error },
  pressed: { opacity: 0.78 },
  print: { margin: 6, padding: 8, paddingBottom: 13, backgroundColor: '#fffefa', borderWidth: 1, borderColor: '#ded3bf', boxShadow: '0px 1px 1px #4939222b, 0px 3px 4px -1px #49392232' },
  tape: { position: 'absolute', width: 44, height: 15, backgroundColor: '#d9c29ac7' },
  topTape: { top: 0, left: -9, transform: [{ rotate: '-24deg' }] },
  bottomTape: { bottom: 0, right: -9, transform: [{ rotate: '-24deg' }] },
  caption: { alignItems: 'center', gap: 2 },
  captionText: { textAlign: 'center', fontFamily: storyHandwriting[0], fontSize: 24, lineHeight: 33 },
  date: { color: colors.muted, fontSize: 13, lineHeight: 21 },
});
