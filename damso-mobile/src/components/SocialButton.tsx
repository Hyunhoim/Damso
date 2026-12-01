import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Copy } from './Ui';
import { socialNames, type SocialProvider } from '../data/social';
import { fonts } from '../theme';

export function SocialButton({ provider, onPress, disabled, label }: { provider: SocialProvider; onPress: () => void; disabled?: boolean; label?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label || `${socialNames[provider]}로 시작하기`} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.button, s[provider], pressed && { opacity: 0.8 }, disabled && { opacity: 0.6 }]}>
    <View style={s.logo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {provider === 'kakao' ? <Svg width={24} height={24} viewBox="61.5225 16.5225 12.9555 12.9555"><Path fill="#000000" d="M68.001 16.5225C64.4222 16.5225 61.5225 19.0037 61.5225 22.0641C61.5225 24.0312 62.7219 25.7596 64.5292 26.7423L63.9181 29.2113C63.8954 29.285 63.9132 29.364 63.9619 29.4184C63.9975 29.457 64.0461 29.478 64.0931 29.478C64.1337 29.478 64.1742 29.464 64.2082 29.4341L66.834 27.5144C67.2117 27.5723 67.6007 27.6039 67.9994 27.6039C71.5767 27.6039 74.478 25.1226 74.478 22.0623C74.478 19.002 71.5783 16.5225 68.001 16.5225Z" /></Svg> : <Image source={provider === 'google' ? require('../../assets/social/google.png') : require('../../assets/social/naver.png')} style={provider === 'naver' ? s.naverLogo : s.image} resizeMode="contain" />}
    </View><Copy style={[s.label, { color: provider === 'naver' ? '#FFFFFF' : '#1F1F1F' }]}>{label || `${socialNames[provider]}로 시작하기`}</Copy>
  </Pressable>;
}
const s = StyleSheet.create({ button: { minHeight: 64, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }, kakao: { backgroundColor: '#FEE500' }, google: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#747775' }, naver: { backgroundColor: '#03A94D' }, logo: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' }, image: { width: 24, height: 24 }, naverLogo: { width: 48, height: 48 }, label: { flex: 1, textAlign: 'center', marginRight: 32, fontFamily: fonts.bold, fontSize: 18, lineHeight: 28 } });
