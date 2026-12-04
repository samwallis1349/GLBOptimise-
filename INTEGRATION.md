# Retarget Baker (`/retarget-baker`) — Integration Guide

## Overview
**Retarget Baker** is a client-side browser tool for Asset Bench (`https://www.assetbench.co.uk/retarget-baker`) that retargets skeletal and facial animations from any source skeleton onto the user's own rigged character and bakes them in as clips on the character's existing bones.

- **Zero mutation guarantee**: The character's mesh, materials, skin weights (`JOINTS_0` / `WEIGHTS_0`) and bone names are never changed; clips are only added.
- **100% on-device**: All parsing, topology detection, world-space retargeting, two-bone IK and GLB/FBX export run locally in the browser.
- **Download gating**: Every download (`.glb`, `.fbx`, motion-only `.glb`, and mapping `.json`) goes through the single `saveBytes()` helper in `src/tools/retarget-baker/loaders.js` (an `<a download>` click), so `src/services/DownloadGate.js` counts free downloads automatically.

---

## Files & Entry Points

### Tool Modules (`src/tools/retarget-baker/`)
- `src/tools/retarget-baker/index.js` — Exports `mount(container)` returning a cleanup function. Implements the 3-step UI (1. Character, 2. Animations & Bone Mapping + Advanced Options, 3. Bake & Download) and the side-by-side 3D stage (Target character + Amber source skeleton standing on the grid).
- `src/tools/retarget-baker/retarget-baker.css` — Styling for the 3-step panel, 3D stage HUD, transport bar, mapping table, and report cards.
- `src/tools/retarget-baker/skeleton.js` — `detectHumanoid`, `extractRestPose` (world-space vs mesh-space bind matrix auto-selection, plus `auto` / `bind` / `scene` / `first-frame` / `t-pose` modes), `buildBoneMapping`, `autoFillChainMapping`, and `localStorage` / JSON mapping persistence.
- `src/tools/retarget-baker/retarget.js` — `retargetClip`, `canUseSameSkeletonFastPath`, `findMovingSourceBones` (partial clip layering), `cleanClipName`, and `sortClipsIdleFirst`.
- `src/tools/retarget-baker/ik.js` — `solveTwoBoneIK`, `detectPlantedFootFrames`, and `computeLockedFootTargets` for two-bone leg IK foot locking and chest-relative arm IK.
- `src/tools/retarget-baker/blendshapes.js` — `normalizeBlendshapeName` and `retargetBlendshapeTracks` (ARKit 52 / VRM / FACS morph-target track retargeting).
- `src/tools/retarget-baker/report.js` — `pruneRedundantKeys` (lossless collinear/slerp key removal), `checkLoopPop`, `checkRotationSpikes`, and `checkFootSliding`.
- `src/tools/retarget-baker/loaders.js` — Multi-format loaders (`.glb`, `.gltf`, `.fbx`, `.vrm`, `.vrma`, `.bvh`, `.dae`, `.zip`), VRM 0.x/1.0 & VRMA humanoid extension parser, and exporters (`exportCombinedGlb`, `exportCombinedFbx`, `exportMotionOnlyGlb`, `saveBytes`).
- `src/tools/retarget-baker/presets.js` — Built-in synthetic rig & animation presets for instant in-browser demos and E2E testing.

### Site Configuration & Guides
- `src/shared/config/tools.js`:
  - Added `'animation'` category (`Animation & Rigging`) to `CATEGORIES`.
  - Registered `'retarget-baker'` in `TOOLS` (route `/retarget-baker`, category `'animation'`).
  - Added `'retarget-baker'` to `POPULARITY_ORDER`.
- `src/pages/tools/ToolsPage.js` — Updated `FILTERS` to include every category in `CATEGORIES` dynamically.
- `src/shared/config/toolProducts.js` — Added `'retarget-baker'` to `TOOL_PRODUCTS`.
- `src/shared/config/toolNews.js` — Added release notes and T-pose/A-pose pro tip for `'retarget-baker'`.
- `src/shared/config/toolGuides.js` — Added how-to steps and FAQs for `'retarget-baker'`.
- `src/shared/config/guides.js` — Added technical guide article `retarget-animations-onto-any-character` (`/guides/retarget-animations-onto-any-character`).
- `tests/retarget-baker.test.mjs` — Unit test suite (`node:test`) covering all synthetic rig families, rest poses, facing axes, `0.01` Armature scale, BVH, ZIP, VRM, IK, blendshapes, and reports.

---

## Handling Rig Clashes Across Popular Rig Families

| Rig Family | Typical Bone Names | Rest Pose & Scale Quirks | How Retarget Baker Prevents Clashes |
| :--- | :--- | :--- | :--- |
| **Mixamo** | `mixamorigHips`, `mixamorigLeftArm`, `mixamorigLeftUpLeg` | T-Pose; `Armature` parent often has `-90°` X rotation and `0.01` scale; clips named `Armature\|mixamo.com\|Layer0`. | strips `Armature\|mixamo.com` pipes into clean names; converts world hip positions through full `hips.parent.matrixWorld.invert()` so `0.01` scale never drifts; uses lossless key-for-key fast path when retargeting Mixamo → Mixamo. |
| **Character Creator / AccuRig** | `CC_Base_Hip`, `CC_Base_Pelvis`, `CC_Base_Waist`, `CC_Base_L_Thigh`, `CC_Base_L_Upperarm` | A-Pose; `CC_Base_Hip` splits into `CC_Base_Waist` (spine) and `CC_Base_Pelvis` (legs). | Topology detector selects `CC_Base_Hip` (where the spine and both leg chains meet) rather than `CC_Base_Pelvis`, and region validation blocks `CC_Base_Pelvis` from overriding `hips`. |
| **Unreal Engine Mannequin** | `pelvis`, `spine_01..03`, `clavicle_l`, `upperarm_l`, `lowerarm_l`, `hand_l`, `thigh_l`, `calf_l`, `foot_l`, `ball_l` | A-Pose; 3+ spine bones; twist bones (`upperarm_twist_01_l`, `thigh_twist_01_l`). | Filters `*twist*`, `*roll*`, and `*ik*` helper bones out of main limb paths; maps variable-length spine chains by normalized position along the spine. |
| **Meshy / Tripo / AI Auto-Rigs** | `Hips`, `Spine01`, `LeftUpperArm` or generic `Bone.001..Bone.052` | Often A-Pose with `0.01` centimetre Armature scale or unnamed `Bone.###` chains. | Pure 3D topology solver maps hips, feet, head, arms, and hands (where $\ge 3$ finger chains split) even when every bone is named `Bone.###`, and aligns A-pose limbs to T-pose source directions at rest. |
| **VRM 0.x / 1.0 & VRMA** | `J_Bip_C_Hips`, `J_Bip_L_UpperArm`, etc. | VRM 0.x models face `-Z`; VRM 1.0 models face `+Z`; carry explicit `VRMC_vrm` / `VRM` / `VRMC_vrm_animation` JSON tables. | Reads `gltf.parser.json.extensions` directly for exact humanoid slot assignment, and uses toe direction (`frameQuat`) to rotate motiondeltas cleanly between `-Z` and `+Z` facing frames. |
| **BVH Motion Capture** | `Hips`, `LeftUpLeg`, `LeftFoot`, `End Site` | Rest pose (`OFFSET 0 0 0`) often sits on a different vertical floor than the motion frames; multiple leaves share `ENDSITE`. | Renames `ENDSITE` nodes uniquely (`LeftFoot_Toes`, `Head_End`) and measures standing hip height from where the animation's feet actually touch down across the clip frames. |

---

## Verification & Deployment Checklist
1. **Run unit tests**:
   ```bash
   npm test
   ```
2. **Build static SPA & pre-rendered SEO pages** (`/retarget-baker.html` and `/guides/retarget-animations-onto-any-character.html` are generated automatically by `scripts/seo-pages.mjs` during `vite build`):
   ```bash
   npm run build
   ```
3. **Deploy to Cloudflare Workers** (never push to the old GitHub repo `samwallis1349/GLBOptimise-`):
   ```bash
   npx wrangler deploy
   ```
