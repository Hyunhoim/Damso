import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';

const clip = require('../../assets/damso-logo-intro.mp4');
const logo = require('../../assets/damso-logo.png');

export function StartupIntro({ onFinish }: { onFinish: () => void }) {
  const player = useVideoPlayer(clip, (instance) => { instance.muted = true; });

  useEffect(() => {
    const ended = player.addListener('playToEnd', onFinish);
    const status = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onFinish();
    });
    // Let the app open even when the platform cannot play the bundled clip.
    const timeout = setTimeout(onFinish, 5000);
    player.play();
    return () => {
      ended.remove();
      status.remove();
      clearTimeout(timeout);
    };
  }, [player, onFinish]);

  return (
    <View style={s.overlay} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={logo} style={s.logo} />
      <VideoView player={player} nativeControls={false} contentFit="contain" surfaceType="textureView" style={s.video} />
    </View>
  );
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#e9e5dd', justifyContent: 'center', alignItems: 'center' },
  logo: { width: 200, height: 200 },
  video: { position: 'absolute', width: '100%', aspectRatio: 1, maxWidth: 820 },
});
