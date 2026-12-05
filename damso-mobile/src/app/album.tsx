import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AlbumContent } from '../components/AlbumContent';
import { Copy, Icon } from '../components/Ui';
import { colors } from '../theme';

export default function Album() {
  return <SafeAreaView style={s.screen}>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={s.back}>
      <Icon name="back" /><Copy>기억의 서재</Copy>
    </Pressable>
    <AlbumContent />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64, paddingHorizontal: 24 },
});
