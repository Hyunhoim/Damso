// Web: recordings and picked images are blob: or data: URLs.
export async function filePart(uri: string): Promise<Blob> {
  return (await fetch(uri)).blob();
}
