# RigForge

Browser-based auto-rigging for humanoid game characters. Files stay on your computer.

## Run

Needs Node.js 22 or newer (nodejs.org). An internet connection is needed for the first install.

On a Mac, double-click `Start RigForge.command`. Or in a terminal, in this folder:

    npm install
    npm run dev

Then open the address it prints. `npm test` runs the tests.

## Use

1. Upload an FBX, GLB, GLTF or OBJ (drop textures with it), or load a sample mannequin.
2. Confirm T-pose or A-pose.
3. Drag the joint markers (Front view for height and width, Side view for depth).
   Files with an existing skeleton reuse its joint positions, and its animations are carried over.
   Hands can have 3, 4 or 5 digits, with a point on every knuckle.
4. Pick a rig preset: Unreal Engine 5 naming, Unity Humanoid, Mixamo compatible, Mobile.
5. Generate the skeleton and skin.
6. Test with the built-in animations or an imported BVH/FBX, and paint weights.
7. Export GLB. For FBX, also download the script and run it with Blender.

## Hands

In step 6, "Finger curl" sets how far fingers bend and "Stop fingers at the palm" switches collision.

## Limits

- Finger collision is approximate, and thumbs still look stiff.
- Bone axes are world-aligned. Retarget in your engine; stock Unreal or Mixamo animations will not apply directly.
- Finger markers are a rough guess and usually need adjusting on characters without a skeleton.
- Previews and GLB export use 4 influences per vertex.
- Not built: VRM export, adding or removing bones, AI marker suggestions.
