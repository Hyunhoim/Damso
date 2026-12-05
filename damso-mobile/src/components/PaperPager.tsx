import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { Copy, Icon } from './Ui';

export function PaperPager({ count, renderPage, tail }: {
  count: number;
  renderPage: (index: number) => ReactNode;
  tail?: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const [destination, setDestination] = useState<number | null>(null);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState({ progress: 0, pull: 0 });
  const progress = useRef(new Animated.Value(0)).current;
  const active = useRef<{ next: number; step: number; offset: number; distance: number; dragging: boolean } | null>(null);
  const startOffset = useRef(0);
  const pull = useRef(0);
  const last = Math.max(0, count - 1);
  const page = Math.min(index, last);
  const target = !reduceMotion && destination !== null && destination <= last && destination !== page ? destination : null;
  const forward = target !== null && target > page;

  useEffect(() => {
    let active = true;
    const update = (enabled: boolean) => { if (active) setReduceMotion(enabled); };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => update(true));
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    const listener = progress.addListener(({ value }) => setFrame({ progress: value, pull: pull.current }));
    return () => { progress.removeListener(listener); progress.stopAnimation(); };
  }, [progress]);

  const settle = useCallback((commit: boolean, duration: number) => {
    const turn = active.current;
    if (!turn) return;
    turn.dragging = false;
    const finish = () => {
      if (commit) setIndex(turn.next);
      active.current = null;
      setDestination(null);
    };
    if (reduceMotion || !size.width) { finish(); return; }
    Animated.timing(progress, {
      toValue: commit ? 1 : 0,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
      isInteraction: false,
    }).start(({ finished }) => { if (finished) finish(); });
  }, [progress, reduceMotion, size.width]);

  const begin = useCallback((step: number, offset: number, dragging: boolean) => {
    const next = page + step;
    if (active.current || next < 0 || next > last) return;
    active.current = { next, step, offset, distance: Math.abs(offset), dragging };
    pull.current = 0;
    progress.setValue(Math.min(1, Math.abs(offset) / Math.max(1, size.width)));
    setDestination(next);
    if (!dragging) settle(true, 470);
  }, [last, page, progress, settle, size.width]);

  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) => {
      const next = page + (dx < 0 ? 1 : -1);
      const diagonal = dx * dy > 0;
      if (active.current || next < 0 || next > last || numberActiveTouches > 1 || Math.abs(dx) < 14 || Math.abs(dx) <= Math.abs(dy) * (diagonal ? 0.85 : 1.5)) return false;
      startOffset.current = dx;
      return true;
    },
    onPanResponderGrant: () => begin(startOffset.current < 0 ? 1 : -1, startOffset.current, true),
    onPanResponderMove: (_, { dx, dy }) => {
      const turn = active.current;
      if (!turn?.dragging) return;
      turn.distance = -turn.step * (turn.offset + dx) + Math.max(0, -turn.step * dy) * 0.3;
      if (reduceMotion || !size.width) return;
      pull.current = Math.max(-1, Math.min(1, -turn.step * dy / Math.max(1, size.height * 0.45)));
      progress.setValue(Math.max(0, Math.min(1, turn.distance / size.width)));
    },
    onPanResponderRelease: (_, { vx }) => {
      const turn = active.current;
      if (!turn?.dragging) return;
      const { distance } = turn;
      const commit = distance >= Math.max(48, size.width * 0.24) || (distance >= 40 && -turn.step * vx > 0.45);
      settle(commit, commit ? 330 : 230);
    },
    onPanResponderTerminate: () => { if (active.current?.dragging) settle(false, 230); },
  }), [begin, last, page, progress, reduceMotion, settle, size]);

  const pages = useMemo(() => (target === null ? [page] : [page, target]).map(sheet => ({
    sheet,
    content: <>{renderPage(sheet)}{sheet === last && tail}</>,
  })), [last, page, renderPage, tail, target]);
  const { width, height } = size;
  const amount = forward ? frame.progress : 1 - frame.progress;
  const bend = Math.sin(Math.PI * amount);
  const degrees = 39 + frame.pull * 13;
  const radians = degrees * Math.PI / 180;
  const nx = Math.cos(radians);
  const ny = Math.sin(radians);
  const travel = (width * nx + height * ny) * (0.5 - amount);
  const foldX = width / 2 + nx * travel;
  const foldY = height / 2 + ny * travel;
  const extent = width + height;
  // The crease advances from bottom right. Only draw the segment that intersects the paper.
  const start = Math.max((foldX - width) / ny, -foldY / nx);
  const end = Math.min(foldX / ny, (height - foldY) / nx);
  const startX = foldX - ny * start;
  const startY = foldY + nx * start;
  const endX = foldX - ny * end;
  const endY = foldY + nx * end;
  const shadowWidth = width * (0.045 + 0.1 * bend) * bend;
  const curlWidth = Math.min((end - start) * 0.46, width * 0.31) * Math.pow(bend, 0.55);
  const curlRim = `M ${startX} ${startY} Q ${(startX + endX) / 2 - nx * curlWidth * 1.9} ${(startY + endY) / 2 - ny * curlWidth * 1.9} ${endX} ${endY}`;
  const previousDisabled = destination !== null || page === 0;
  const nextDisabled = destination !== null || page === last;

  return <>
    <View testID="paper-stack" style={s.book}>
      <View pointerEvents="none" style={[s.leafEdge, s.leafBottom]} />
      <View pointerEvents="none" style={[s.leafEdge, s.leafMiddle]} />
      <View pointerEvents="none" style={[s.leafEdge, s.leafTop]} />
      <View testID="paper-page" style={[s.page, Platform.OS === 'web' && webTouch]} onLayout={({ nativeEvent: { layout } }) => {
        const width = Math.max(0, layout.width - paperBorder * 2);
        const height = Math.max(0, layout.height - paperBorder * 2);
        setSize(current => current.width === width && current.height === height ? current : { width, height });
      }} {...swipe.panHandlers}>
        {pages.map(({ sheet, content }) => {
          const rotating = target !== null && sheet === (forward ? page : target);
          return <View
            key={sheet}
            testID={rotating ? 'turning-sheet' : undefined}
            pointerEvents={target === null ? 'auto' : 'none'}
            aria-hidden={sheet !== page}
            accessibilityElementsHidden={sheet !== page}
            importantForAccessibility={sheet === page ? 'auto' : 'no-hide-descendants'}
            style={rotating ? [s.clip, {
              width: extent, height: extent * 2, left: foldX - extent, top: foldY - extent,
              transform: [{ rotate: `${degrees}deg` }],
            }] : s.sheet}
          >
            <View style={[s.sheet, rotating && {
              right: undefined, bottom: undefined, width, height,
              left: extent - foldX, top: extent - foldY,
              transformOrigin: [foldX, foldY, 0], transform: [{ rotate: `${-degrees}deg` }],
            }]}>
              {paperGrain}
              <ScrollView style={s.scroll} contentContainerStyle={s.content}>{content}</ScrollView>
            </View>
          </View>;
        })}
        {target !== null && height > 0 && bend > 0.008 && <View testID="paper-curl" pointerEvents="none" accessible={false} style={s.curl}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}>
            <Defs>
              <LinearGradient id="curl-paper" x1={foldX - nx * curlWidth} y1={foldY - ny * curlWidth} x2={foldX} y2={foldY} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#fffdf5" />
                <Stop offset="0.45" stopColor="#f8eedc" />
                <Stop offset="0.83" stopColor="#e8d6b8" />
                <Stop offset="1" stopColor="#c9af8d" />
              </LinearGradient>
              <LinearGradient id="curl-shadow" x1={foldX} y1={foldY} x2={foldX + nx * shadowWidth} y2={foldY + ny * shadowWidth} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#594129" stopOpacity={0.42 * bend} />
                <Stop offset="0.14" stopColor="#594129" stopOpacity={0.23 * bend} />
                <Stop offset="0.55" stopColor="#594129" stopOpacity={0.055 * bend} />
                <Stop offset="1" stopColor="#594129" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={`M ${startX} ${startY} L ${endX} ${endY} l ${nx * shadowWidth} ${ny * shadowWidth} L ${startX + nx * shadowWidth} ${startY + ny * shadowWidth} Z`} fill="url(#curl-shadow)" />
            <Path d={`${curlRim} Z`} fill="url(#curl-paper)" />
          </Svg>
        </View>}
        {bookSpine}
        {page < last && <Pressable accessibilityRole="button" accessibilityLabel="오른쪽 아래 모서리로 다음 장 넘기기" disabled={nextDisabled} onPress={() => begin(1, 0, false)} style={[s.corner, Platform.OS === 'web' && webCorner]}>
          {destination === null && <Svg width={17} height={17} viewBox="0 0 17 17" aria-hidden={true}>
            <Path d="M0 17 Q11 15 17 0 L17 17 Z" fill="#eadbc2" />
            <Path d="M0 17 Q11 15 17 0" fill="none" stroke="#c6b090" strokeWidth={0.75} />
          </Svg>}
        </Pressable>}
      </View>
    </View>
    {count > 0 && <View style={s.footer}>
      <Pressable accessibilityRole="button" disabled={previousDisabled} onPress={() => begin(-1, 0, false)} style={({ pressed }) => [s.control, page === 0 && s.dim, pressed && s.controlPressed]}>
        <Icon name="back" size={16} /><Copy style={s.controlText}>이전</Copy>
      </Pressable>
      <Copy accessibilityLabel={`읽을 수 있는 ${count}쪽 중 ${page + 1}쪽`} accessibilityLiveRegion="polite" style={s.position}>{page + 1} / {count}</Copy>
      <Pressable accessibilityRole="button" disabled={nextDisabled} onPress={() => begin(1, 0, false)} style={({ pressed }) => [s.control, page === last && s.dim, pressed && s.controlPressed]}>
        <Copy style={s.controlText}>다음</Copy><View style={s.nextArrow}><Icon name="back" size={16} /></View>
      </Pressable>
    </View>}
  </>;
}

const webTouch = { touchAction: 'pan-y', userSelect: 'none' } as ViewStyle;
const webCorner = { touchAction: 'none' } as ViewStyle;
const paperBorder = 1;
const s = StyleSheet.create({
  book: { flex: 1, minHeight: 0, marginHorizontal: 10, marginTop: 8, paddingRight: 6, paddingBottom: 6 },
  leafEdge: { position: 'absolute', borderWidth: 1, borderRadius: 5 },
  leafBottom: { top: 6, left: 4, right: 0, bottom: 0, backgroundColor: '#e6d6bb', borderColor: '#baaa92', boxShadow: '0px 2px 4px #52422e24' },
  leafMiddle: { top: 4, left: 3, right: 2, bottom: 2, backgroundColor: '#eee0c7', borderColor: '#c6b496' },
  leafTop: { top: 2, left: 2, right: 4, bottom: 4, backgroundColor: '#f5ead4', borderColor: '#d1bea0' },
  page: { flex: 1, minHeight: 0, backgroundColor: '#fffaf0', borderWidth: paperBorder, borderColor: '#d6c6aa', borderRadius: 5, overflow: 'hidden' },
  sheet: { ...StyleSheet.absoluteFill, backgroundColor: '#fffaf0', overflow: 'hidden' },
  clip: { position: 'absolute', zIndex: 1, overflow: 'hidden', transformOrigin: 'right center' },
  curl: { ...StyleSheet.absoluteFill, zIndex: 2 },
  spine: { position: 'absolute', top: 0, left: 0, bottom: 0, width: 15, zIndex: 3 },
  corner: { position: 'absolute', right: 0, bottom: 0, width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'flex-end', zIndex: 3 },
  scroll: { flex: 1, minHeight: 0 },
  content: { paddingTop: 16, paddingBottom: 14, paddingLeft: 24, paddingRight: 16, gap: 9 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 12, paddingTop: 4 },
  control: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, minHeight: 48, minWidth: 68, paddingHorizontal: 4, borderRadius: 7 },
  controlPressed: { backgroundColor: '#52644418' },
  controlText: { color: colors.green, fontFamily: fonts.bold, fontSize: 16, lineHeight: 25 },
  position: { color: colors.muted, fontSize: 14, lineHeight: 23, fontVariant: ['tabular-nums'], textAlign: 'center', flexShrink: 1 },
  nextArrow: { transform: [{ rotate: '180deg' }] },
  dim: { opacity: 0.45 },
});

const bookSpine = <View testID="paper-spine" pointerEvents="none" accessible={false} style={s.spine}>
  <Svg width="100%" height="100%">
    <Defs><LinearGradient id="paper-spine-shade" x1="0%" y1="0%" x2="100%" y2="0%">
      <Stop offset="0%" stopColor="#725638" stopOpacity={0.26} />
      <Stop offset="22%" stopColor="#725638" stopOpacity={0.14} />
      <Stop offset="29%" stopColor="#725638" stopOpacity={0.22} />
      <Stop offset="65%" stopColor="#b09674" stopOpacity={0.11} />
      <Stop offset="100%" stopColor="#b09674" stopOpacity={0} />
    </LinearGradient></Defs>
    <Rect width="100%" height="100%" fill="url(#paper-spine-shade)" />
  </Svg>
</View>;

const paperGrain = <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
  <Svg width="100%" height="100%" viewBox="0 0 360 280" preserveAspectRatio="none">
    <Path d="M15 7l3 1m-2 8l2-1m-4 10l4 1m-2 12l3-1m-3 12l2 1m-4 8l4-1m-2 14l3 1m-4 8l2-1m0 12l2 1m-4 10l3 1m-2 12l2-1m-3 10l3 1m-1 11l3-1m-4 13l3 1m-3 12l2-1m-2 13l3 1m-3 11l2-1m0 12l3 1m-5 9l3-1m-3 11l2 1m-1 12l3-1m-4 11l2 1m0 11l2 1m-3 11l3-1m-4 11l3 1m0 10l2-1 M351 6l3 1m-2 10l3-1m-4 11l3 1m-2 9l3 1m-4 12l3 1m-2 10l2-1m-3 10l3 1m-3 12l3-1m-3 11l2 1m-1 13l3 1m-4 10l3-1m-4 12l3 1m-1 12l3-1m-4 12l3 1m-2 11l2-1m-3 13l3 1m-1 12l2 1m-4 8l3-1m-3 11l2 1m0 11l3-1m-3 10l2 1m-4 9l3-1m-3 12l3 1m-1 13l2-1m-3 10l2 1m-3 9l3-1" fill="none" stroke="#998468" strokeWidth={0.65} strokeOpacity={0.22} strokeLinecap="round" />
  </Svg>
</View>;
