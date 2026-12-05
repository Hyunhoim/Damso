import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { parseRoomMessage } from '../data/stories';

export type RoomSurfaceProps = { onReady: () => void; onError: () => void; onOpenAlbum: () => void; onOpenLibrary: () => void; onClosePanel: () => void; resetFocus: number };
export default function RoomSurface({ onReady, onError, onOpenAlbum, onOpenLibrary, onClosePanel, resetFocus }: RoomSurfaceProps) {
  const viewer = useRef<WebView<unknown>>(null);
  useEffect(() => {
    if (resetFocus) viewer.current?.injectJavaScript("window.dispatchEvent(new Event('damso-close-panel')); true;");
  }, [resetFocus]);
  // Emulator default; physical devices need EXPO_PUBLIC_LIBRARY_3D_URL pointing to the deployed viewer.
  const base = process.env.EXPO_PUBLIC_LIBRARY_3D_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:5174/' : 'http://localhost:5174/');
  const uri = new URL(base); uri.searchParams.set('embedded', '1');
  return <WebView<unknown>
    ref={viewer}
    source={{ uri: uri.href }}
    style={{ flex: 1, backgroundColor: '#ece8e1' }}
    originWhitelist={[uri.origin]}
    onShouldStartLoadWithRequest={request => request.url === 'about:blank' || request.url.startsWith(`${uri.origin}/`)}
    onError={onError}
    onHttpError={event => { if (event.nativeEvent.url === uri.href) onError(); }}
    onMessage={event => {
      const source = event.nativeEvent.url;
      if (source !== uri.origin && !source.startsWith(`${uri.origin}/`)) return;
      const status = parseRoomMessage(event.nativeEvent.data);
      if (status === 'ready') onReady();
      if (status === 'error') onError();
      if (status === 'album') onOpenAlbum();
      if (status === 'library') onOpenLibrary();
      if (status === 'close') onClosePanel();
    }}
    javaScriptEnabled
    domStorageEnabled={false}
  />;
}
