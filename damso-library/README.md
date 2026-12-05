# 담소

Three.js로 구현한 담소 3D 기억의 서재입니다. 앱에서 열면 책과 액자를 눌러 기존 이야기와 가족 앨범을 볼 수 있습니다.

## Run

```bash
npm run dev
```

## Current Scope

- React + Vite + React Three Fiber
- Meshopt로 압축한 `public/models/Room.meshopt.glb`를 먼저 로드합니다.
- 첫 장면이 뜬 뒤 `public/models/Room.edges.bin`의 외곽선을 추가합니다.
- 책과 액자에 카메라를 맞추고 패널을 닫으면 이전 시점으로 돌아갑니다.

## 모델 갱신

Blender에서 메시 이름을 유지해 텍스처 없는 원본 GLB를 내보낸 뒤, 같은 파일에서 모델과 외곽선을 생성합니다.

```bash
npx --package @gltf-transform/cli gltf-transform meshopt Room.glb public/models/Room.meshopt.glb --level medium
node scripts/build-room-outline.mjs Room.glb public/models/Room.edges.bin
```
