import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storyHandwriting } from '../data/handwriting';
import { colors, fonts } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { Copy, Icon } from './Ui';

const options = ['첫 번째 글씨체', '두 번째 글씨체', '세 번째 글씨체'];

export function HandwritingPicker({ visible, selected, onChoose, onClose }: {
  visible: boolean; selected: number; onChoose: (index: number) => void; onClose: () => void;
}) {
  const reducedMotion = useReducedMotion();

  return <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent accessibilityLabel="글씨체 선택"
    animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={onClose}>
    <View style={s.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} tabIndex={-1} />
      <SafeAreaView edges={['bottom']} style={s.sheet} accessibilityViewIsModal>
        <View style={s.header}>
          <Copy accessibilityRole="header" style={s.title}>글씨체 선택</Copy>
          <Pressable accessibilityRole="button" accessibilityLabel="글씨체 선택 닫기" onPress={onClose}
            style={({ pressed }) => [s.close, pressed && s.pressed]}><Icon name="close" size={22} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.options} accessibilityRole="radiogroup" accessibilityLabel="이야기 글씨체">
          {storyHandwriting.map((fontFamily, index) => <Pressable key={fontFamily} accessibilityRole="radio"
            accessibilityLabel={options[index]} accessibilityState={{ checked: index === selected }} onPress={() => onChoose(index)}
            style={({ pressed }) => [s.option, index === selected && s.selected, pressed && s.pressed]}>
            <Copy style={[s.preview, { fontFamily }]}>우리 가족의 이야기</Copy>
            {index === selected && <Icon name="check" size={22} />}
          </Pressable>)}
        </ScrollView>
      </SafeAreaView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#35323859' },
  sheet: { width: '100%', maxWidth: 440, maxHeight: '80%', borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.surface },
  header: { paddingHorizontal: 24, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 30 },
  close: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center' },
  options: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24, gap: 10 },
  option: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderRadius: 12, borderColor: colors.line },
  selected: { backgroundColor: colors.sage, borderColor: colors.green },
  preview: { flex: 1, fontSize: 24, lineHeight: 32 },
  pressed: { opacity: 0.75 },
});
