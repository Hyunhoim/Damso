import { Stack } from 'expo-router';
import { Stack as WebStack } from 'expo-router/js-stack';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BackendProvider, useBackend } from '../BackendState';
import { AppProvider } from '../AppState';
import { StartupIntro } from '../components/StartupIntro';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';

const slideScreens = ['onboarding', 'account', 'story/[id]'];

function AccountStack() {
  const backend = useBackend();
  const reducedMotion = useReducedMotion();
  if (!backend.ready) return <View style={s.loading}><ActivityIndicator color={colors.green} size="large" accessibilityLabel="로그인 상태를 확인하는 중" /></View>;
  const accountKey = backend.profile?.id || 'guest';
  if (Platform.OS === 'web') {
    return <WebStack key={accountKey} screenOptions={({ route }) => ({
      headerShown: false,
      cardStyle: { backgroundColor: colors.surface },
      animation: !reducedMotion && slideScreens.includes(route.name) ? 'slide_from_right' : 'none',
    })} />;
  }
  return <Stack key={accountKey} screenOptions={({ route }) => ({
    headerShown: false,
    contentStyle: { backgroundColor: colors.surface },
    animation: !reducedMotion && slideScreens.includes(route.name) ? 'slide_from_right' : 'none',
  })} />;
}
export default function RootLayout() {
  const { width } = useWindowDimensions();
  const [introVisible, setIntroVisible] = useState(true);
  const finishIntro = useCallback(() => setIntroVisible(false), []);
  const [loaded, error] = useFonts({
    'Paperlogy-Regular': require('../../assets/fonts/Paperlogy-4Regular.ttf'),
    'Paperlogy-Bold': require('../../assets/fonts/Paperlogy-7Bold.ttf'),
    'Paperlogy-ExtraBold': require('../../assets/fonts/Paperlogy-8ExtraBold.ttf'),
    FlowerRoad: require('../../assets/fonts/SangSangFlowerRoad.ttf'),
    StoryHandOne: require('../../assets/fonts/StoryHandOne.ttf'),
    StoryHandTwo: require('../../assets/fonts/StoryHandTwo.ttf'),
    StoryHandThree: require('../../assets/fonts/StoryHandThree.ttf'),
  });
  const desktop = Platform.OS === 'web' && width >= 768;
  useEffect(() => { if (Platform.OS === 'web') document.documentElement.lang = 'ko'; }, []);
  return (
    <View style={s.root}>
      <View style={s.root} accessibilityElementsHidden={introVisible} importantForAccessibility={introVisible ? 'no-hide-descendants' : 'auto'}>
        {loaded || error ? (
          <SafeAreaProvider><AppProvider><BackendProvider><StatusBar style="dark" /><View style={[s.outer, desktop && s.desktop]}><View style={[s.app, desktop && s.frame]}><AccountStack /></View></View></BackendProvider></AppProvider></SafeAreaProvider>
        ) : <View style={s.loading}><ActivityIndicator color={colors.green} size="large" /></View>}
      </View>
      {introVisible && <StartupIntro onFinish={finishIntro} />}
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1 },
  loading: { flex: 1, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center' },
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.paper }, desktop: { paddingVertical: 24 },
  app: { flex: 1, width: '100%', maxWidth: 440, backgroundColor: colors.surface, overflow: 'hidden' },
  frame: { borderRadius: 28, borderWidth: 1, borderColor: colors.line },
});
