import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export async function fileUploadForm(uri: string, webName: string, pickedFile?: Blob) {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const file = pickedFile ?? await (await fetch(uri)).blob();
    form.append('file', file, webName);
  } else {
    form.append('file', new File(uri));
  }
  return form;
}
