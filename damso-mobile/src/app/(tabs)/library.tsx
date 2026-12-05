import { useBackend } from '../../BackendState';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../AppState';
import { Button, Copy, Header, Icon } from '../../components/Ui';
import { type Role } from '../../data/stories';
import { storyHeading } from '../../data/family';
import { colors, fonts } from '../../theme';

const shelfBooks = [
  { height: 78, width: 27, cover: colors.green, trim: '#c7cbab', label: 'rule' },
  { height: 98, width: 31, cover: '#8c9977', trim: '#e9ead5', label: 'frame' },
  { height: 88, width: 28, cover: colors.sand, trim: '#a58969', label: 'plate' },
  { height: 106, width: 32, cover: '#b5b59a', trim: '#f4edda', label: 'frame' },
  { height: 82, width: 26, cover: colors.green, trim: '#c7cbab', label: 'frame' },
  { height: 94, width: 28, cover: '#8c9977', trim: '#e9ead5', label: 'rule', leaning: true },
  { height: 72, width: 29, cover: colors.sand, trim: '#a58969', label: 'plate' },
] as const;

export default function Library() {
  const { stories: previewStories, role, parentLabel } = useApp();
  const backend = useBackend(); const stories = backend.connected ? backend.stories : previewStories;
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function reload(more = false) { if (busy) return; setBusy(true); setError(''); try { if (more) await backend.loadMore(); else await backend.refresh(); } catch (e) { setError(e instanceof Error ? e.message : '서재를 불러오지 못했어요.'); } finally { setBusy(false); } }
  const [filter, setFilter] = useState<'all' | Role>('all');
  const roleHeading = (value: Role) => backend.connected ? value === backend.profile?.role ? '나의 이야기' : value === 'parent' ? `${parentLabel}의 이야기` : `${backend.family?.members.find(member => member.role === 'child')?.full_name || '자녀'}의 이야기` : storyHeading(value, role, parentLabel);
  const visible = stories.filter(story => filter === 'all' || story.author === filter);
  return <SafeAreaView edges={['top']} style={s.screen}><Header /><ScrollView contentContainerStyle={s.content}>
    <Copy accessibilityRole="header" style={s.title}>기억의 서재</Copy><Copy style={s.intro}>우리 가족의 이야기가{`\n`}차곡차곡 쌓이는 곳.</Copy>
    <View testID="library-shelf" style={s.shelf} accessible={false} aria-hidden={true}>
      <View style={s.books}>
        {shelfBooks.map(book => <View key={book.height} style={[s.book, { width: book.width, height: book.height, backgroundColor: book.cover }, 'leaning' in book && s.leaning]}>
          <View style={s.bookBinding} />
          <View style={s.bookEdge} />
          <View style={[s.headband, { backgroundColor: book.trim }]} />
          <View style={s.spineLabel}>
            {book.label === 'rule' ? <View style={[s.labelRule, { backgroundColor: book.trim }]} /> : <View style={[s.labelFrame, { borderColor: book.trim }, book.label === 'plate' && s.labelPlate]}>
              <View style={[s.labelRule, { backgroundColor: book.trim }]} />
            </View>}
          </View>
          <View style={[s.tailband, { borderColor: book.trim }]} />
        </View>)}
      </View>
      <View style={s.shelfLine}><View style={s.shelfLip} /></View>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="3D 화면으로 보기" onPress={() => router.push('/library-3d')} style={({ pressed }) => [s.roomLink, pressed && { opacity: 0.75 }]}><View style={s.roomCopy}><Icon name="cube" size={30} /><View style={s.roomWords}><Copy style={s.roomTitle}>3D 화면으로 보기</Copy><Copy style={s.roomHint}>우리 가족의 서재를 둘러보세요</Copy></View></View><Icon name="arrow" size={24} /></Pressable>
    <Button secondary label="가족 앨범 보기" onPress={() => router.push('/album')} />
    {backend.connected && <Button secondary label="작성 중인 이야기" style={{ marginTop: 14 }} onPress={() => router.push('/drafts')} />}
    <View style={s.section}><Copy style={s.sectionTitle}>남겨둔 이야기</Copy><Copy style={s.sample}>{backend.connected ? '가족 기록' : '예시 포함'} · {stories.length}개</Copy></View>
    <View style={s.filters}>{(['all', 'parent', 'child'] as const).map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={({ pressed }) => [s.filter, filter === value && s.filterActive, pressed && { opacity: 0.72 }]}><Copy style={[s.filterLabel, filter === value && { color: colors.surface }]}>{value === 'all' ? '전체' : roleHeading(value)}</Copy></Pressable>)}</View>
    {visible.length === 0 && <Copy style={s.empty}>아직 남긴 이야기가 없어요.</Copy>}
    {visible.map(story => <Pressable key={story.id} accessibilityRole="button" accessibilityLabel={`${story.title}, ${story.heading || storyHeading(story.author, role, parentLabel)}`} onPress={() => router.push({ pathname: '/story/[id]', params: { id: story.id } })} style={({ pressed }) => [s.story, pressed && { opacity: 0.65 }]}><View style={s.calendar}><Copy style={s.day}>{story.date.slice(-2)}</Copy><Copy style={s.month}>{Number(story.date.slice(5, 7))}월</Copy></View><View style={s.storyCopy}><Copy style={s.author}>{story.heading || storyHeading(story.author, role, parentLabel)}{story.sample ? ' · 예시' : ''}</Copy><Copy style={s.storyTitle}>{story.title}</Copy></View><Icon name="arrow" size={20} /></Pressable>)}
    {backend.connected && <View style={{ gap: 16, marginTop: 24 }}><Button secondary label={busy ? '불러오는 중…' : '서재 새로고침'} disabled={busy} onPress={() => { void reload(); }} />{backend.nextPage !== null && <Button secondary label="이전 이야기 더 보기" disabled={busy} onPress={() => { void reload(true); }} />}{!!error && <Copy accessibilityRole="alert" style={{ color: colors.error }}>{error}</Copy>}</View>}
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface }, content: { paddingHorizontal: 26, paddingTop: 18, paddingBottom: 32 }, title: { fontSize: 32, lineHeight: 48, fontFamily: fonts.heavy }, intro: { marginTop: 12, color: colors.muted, fontSize: 18, lineHeight: 30 },
  shelf: { paddingTop: 24, marginBottom: 24 },
  books: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 7, paddingHorizontal: 8 },
  book: { flexShrink: 1, borderRadius: 3, overflow: 'hidden', alignItems: 'center' },
  leaning: { transform: [{ rotate: '9deg' }] },
  bookBinding: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: '#28241525' },
  bookEdge: { position: 'absolute', right: 1, top: 1, bottom: 1, width: 2, backgroundColor: '#fff9e932' },
  headband: { position: 'absolute', top: 7, left: 6, right: 5, height: 1, opacity: 0.58 },
  spineLabel: { position: 'absolute', top: '28%', left: 5, right: 4, alignItems: 'center' },
  labelRule: { width: '70%', height: 2, borderRadius: 1 },
  labelFrame: { width: '100%', maxWidth: 17, height: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 2 },
  labelPlate: { backgroundColor: '#f4e8d6', height: 16 },
  tailband: { position: 'absolute', bottom: 8, left: 6, right: 5, height: 4, borderTopWidth: 1, borderBottomWidth: 1, opacity: 0.48 },
  shelfLine: { height: 10, borderRadius: 3, backgroundColor: '#c2b298', marginTop: 2, overflow: 'hidden' },
  shelfLip: { height: 3, backgroundColor: '#d8cbb5' },
  roomLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: colors.sage, borderRadius: 14, padding: 18, minHeight: 94 }, roomCopy: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }, roomWords: { flex: 1 }, roomTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 29, color: colors.green }, roomHint: { fontSize: 14, lineHeight: 23, color: colors.muted, marginTop: 3 },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginTop: 34 }, sectionTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 34 }, sample: { fontSize: 13, lineHeight: 22, color: colors.muted },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 18 }, filter: { minHeight: 48, minWidth: 64, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 24, borderWidth: 1, borderColor: colors.line }, filterActive: { backgroundColor: colors.green, borderColor: colors.green }, filterLabel: { fontSize: 16, lineHeight: 25, color: colors.muted },
  story: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 22, borderBottomWidth: 1, borderBottomColor: colors.line, minHeight: 100 }, calendar: { width: 42, alignItems: 'center' }, day: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 37 }, month: { fontSize: 14, lineHeight: 22, color: colors.muted }, storyCopy: { flex: 1 }, author: { color: colors.muted, fontSize: 14, lineHeight: 23, marginBottom: 5 }, storyTitle: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 30 }, empty: { paddingVertical: 32, color: colors.muted },
});
