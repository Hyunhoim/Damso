import { File } from 'expo-file-system';

// iOS/Android: Expo SDK 58 installs expo/fetch as the global fetch, and it only accepts
// Blob-like FormData values. The old React Native `{ uri, name, type }` object fails with
// "Unsupported FormDataPart implementation". expo-file-system's File implements Blob.
export async function filePart(uri: string): Promise<Blob> {
  return new File(uri) as unknown as Blob;
}
