/**
 * Plain-language guide shown under a tool: what it is for, how to use it and
 * common questions. Rendered visibly on the tool page (ToolGuide.js) and into
 * the static HTML crawlers read (scripts/seo-pages.mjs), so the two always
 * match. Keep answers true to what the tool actually does.
 */
export const TOOL_GUIDES = {
  rigforge: {
    heading: 'How to rig a humanoid game character in your browser',
    intro: [
      'RigForge adds a skeleton and skin weights to a humanoid character in T-pose or A-pose. It places the joints from the mesh, or reuses the ones in the file, and you drag any that need correcting.',
      'Weights are measured through the inside of the mesh, so they do not jump between legs or between fingers. Loading, rigging and export all happen in your browser: your model is not uploaded.',
    ],
    steps: [
      'Drop an FBX, GLB, GLTF or OBJ file with its textures, or load a sample mannequin.',
      'Confirm T-pose or A-pose, then drag the joint markers: Front view for height and width, Side view for depth.',
      'Pick a rig preset: Unreal Engine 5 naming, Unity Humanoid, Mixamo compatible or Mobile.',
      'Generate the skeleton and skin, test it with the built-in or an imported animation, and paint any weights that need fixing.',
      'Export a GLB. For FBX, also download the script and run it with Blender.',
    ],
    faqs: [
      { q: 'Is my model uploaded anywhere?', a: 'No. Loading, rigging and export all happen in your browser.' },
      { q: 'How do I get an FBX?', a: 'Export the GLB with the FBX script, then run the script with Blender.' },
      { q: 'Will stock Unreal or Mixamo animations work directly?', a: 'Not as they are. Bone axes are world-aligned, so retarget them in your engine.' },
    ],
  },

  'small-physics-engine': {
    heading: 'How to test ragdolls, colliders, and rigid-body physics on a 3D model',
    intro: [
      'Simple Physics is a browser-local 3D physics workbench built for indie game developers and 3D technical artists. Drop any GLB or glTF character or prop — or start immediately with the built-in studio robot, ornate helm, and treasure chest — to test 6-DOF ragdoll colliders, melee weapon collision sweeps, convex hull and compound box simplification, centre-of-mass inertia diagnostics, cannon-es gravity drop stacking, spring bone secondary motion, and low-poly collision mesh retopology.',
      'Every calculation runs 100% locally in your browser using Three.js and cannon-es with zero file uploads. When your colliders and physics setup look right, export a physics-ready binary GLB with Unreal UCX_, Unity, or Godot collision naming conventions.',
    ],
    steps: [
      'Open Simple Physics and choose one of the 7 workbench modes on the left sidebar (Ragdoll Colliders, Weapon Collision, Collider Simplifier, Physics Diagnostics, Drop Stacking, Spring Bones, or Collision Retopo).',
      'Test live on the built-in rigged character and props, or drag and drop your own .GLB / .glTF model straight into the 3D viewport.',
      'Tune gravity, damping, bone collider inflation, hull vertex budgets, restitution, friction, spring stiffness, or UCX target triangles while watching real-time telemetry and contact normals.',
      'Click Export GLB in the top studio bar to download your physics-ready binary GLB with engine-ready collision meshes.',
    ],
    faqs: [
      {
        q: 'Which physics modes are included in Simple Physics?',
        a: 'It packs 7 interactive 3D physics modes into one workbench: 6-DOF Character Ragdoll & Hitboxes, Weapon & Shield Collision Sweep Testing, Convex Hull & Compound Box Collider Simplification, Centre-of-Mass & Open-Edge Physics Diagnostics, Real cannon-es Rigid-Body Drop Stacking, Spring Bone Secondary Motion Baking, and Collision Mesh Retopology.',
      },
      {
        q: 'Can I drop my own rigged character or prop GLB into the workbench?',
        a: 'Yes. Drag and drop any .glb or .gltf file directly onto the viewport. Character modes auto-fit bone colliders and sockets to your skeleton, while prop modes load your mesh straight into collider simplification, diagnostics, drop stacking, or collision retopology.',
      },
      {
        q: 'Does it export Unreal UCX_ / Unity / Godot collision meshes?',
        a: 'Yes. Choose your target engine naming convention in the inspector (including Unreal UCX_ prefixes) and click Export GLB to download a clean binary GLB ready for Unreal Engine, Unity, Godot, or Three.js.',
      },
      {
        q: 'Are my 3D models uploaded to a server?',
        a: 'No. All Three.js rendering, cannon-es rigid-body simulation, collider solving, and binary GLB export run 100% locally in your browser.',
      },
    ],
  },

  'texture-rewrapper': {
    heading: 'How to change and wrap seamless PBR textures on a 3D model',
    intro: [
      'Texture Rewrapper lets you swap materials and wrap seamless PBR textures onto any GLB, glTF, OBJ or FBX 3D model straight in your browser. Choose from built-in procedural seamless materials (Carbon Weave, Damascus Steel, Brushed Brass, Obsidian Hex, Hammered Copper, Dark Walnut, Noir Gold Marble, and Tactical Grip), drop a single PNG/JPG/WebP image (which automatically gets a tangent-space normal map), or drop a full PBR texture set or .ZIP material pack.',
      'When you upload a .ZIP material pack or multi-selected PBR images, Texture Rewrapper automatically matches Albedo/Diffuse, Normal (including DirectX → OpenGL Y-flip), Roughness (or Glossiness), Metallic, Ambient Occlusion, channel-packed ORM/ARM/MRA maps, Displacement/Height, and Emissive channels, binds them all in lockstep across UV, Triplanar or Cylindrical projection, and embeds every channel into your exported GLB or Texture Pack ZIP. Nothing is ever uploaded.',
    ],
    steps: [
      'Pick one of the built-in studio models (Helmet, Orb, Knot, Block) or drop your own GLB, glTF, OBJ or FBX model into the 3D viewport.',
      'Flick through built-in materials in the optical Fisheye Lens, or drop a single image, multi-selected PBR map files, or a .ZIP PBR material pack.',
      'Click any part on the model — or run Auto-Split 90° — and dial in UV / Triplanar / Cylindrical projection, Wrap Scale, Mirror tiling, Tint, Roughness, Metallic and Bump.',
      'Click Download Wrapped GLB for a game-ready 3D file with embedded PBR maps, or Export Texture Pack (.ZIP) for the GLB plus all maps and a studio PNG preview.',
    ],
    faqs: [
      {
        q: 'Can I upload a .ZIP PBR material pack or multiple PBR maps at once?',
        a: 'Yes. Drop a .ZIP material pack (from Poly Haven, AmbientCG, Substance, or Asset Bench Pack PBR) or select multiple PBR image files together. Texture Rewrapper automatically classifies Albedo/Diffuse, Normal (auto-flipping DirectX _dx normals to OpenGL), Roughness/Glossiness, Metallic, AO, channel-packed ORM/ARM/MRA maps, Displacement/Height, and Emissive maps, and applies all channels together to your model.',
      },
      {
        q: 'Which 3D model and texture formats are supported?',
        a: 'You can import GLB, glTF, OBJ and FBX 3D models and wrap PNG, JPEG, WebP, SVG images, multi-map PBR sets, or .ZIP archives onto them. Exports save as binary GLB with embedded PBR maps or a ZIP containing the wrapped GLB, all active PBR map PNGs, and a studio PNG snapshot.',
      },
      {
        q: 'What if my imported 3D model has stretched or missing UVs?',
        a: 'Switch the bottom viewport projection dock from UV Wrap to Triplanar (Box) or Cylinder. Texture Rewrapper non-destructively re-projects UVs across the mesh so seamless textures wrap cleanly without stretching, and you can toggle Mirror tiling to eliminate repeat seams.',
      },
      {
        q: 'Can I assign different materials to separate parts of one model?',
        a: 'Yes. Click directly on any part in the 3D viewport or pick a part pill under Target Part. If your model arrived as a single merged mesh, click Auto-Split 90° to segment it into logical parts along sharp creases and normal clusters, and toggle Parts Guide to preview colour-coded zones.',
      },
      {
        q: 'Does Texture Rewrapper create normal maps for uploaded images?',
        a: 'Yes. Every uploaded texture automatically gets a tileable height-to-normal tangent-space normal map calculated in the browser, controlled live by the Bump slider and included in both the exported GLB and Texture Pack ZIP.',
      },
      {
        q: 'Are my 3D models or textures uploaded to a server?',
        a: 'No. Everything — 3D rendering, mesh segmentation, UV re-projection, normal-map synthesis and GLB/ZIP export — runs 100% locally in your browser.',
      },
    ],
  },

  'image-to-vector': {
    heading: 'How to convert an image into an editable SVG vector',
    intro: [
      'Image to SVG Converter turns PNG, JPG and WebP illustrations, characters, and logos into clean, colour-layered SVG vectors right in your browser. It clusters colours perceptually in OKLab space, merges subtle shading bands while protecting outlines and highlights, removes tiny speckles, and fits smooth Cubic Bézier curves with preserved interior holes.',
      'Every colour group becomes a real editable SVG layer that you can recolour, hide, rename, merge, split, or export individually as SVG, transparent PNG, high-resolution PNG, vector PDF, or a ZIP of separated colour layers. Nothing is uploaded to a server.',
    ],
    steps: [
      'Drop a PNG, JPG, or WebP image onto Image to SVG Converter (or try one of the built-in samples).',
      'Pick a style preset such as Clean Illustration or Logo Simplification, and set your colour count (2–64).',
      'Click Convert to Vector and drag the before-and-after comparison slider to inspect the result.',
      'Recolour, hide, merge, or split individual colour layers on the right, then export SVG, PNG, PDF, or a separated layers ZIP.',
    ],
    faqs: [
      {
        q: 'Does Image to SVG Converter embed a PNG inside the SVG?',
        a: 'No. Every export is validated before download to guarantee genuine editable <path> vector geometry with zero embedded raster <image> elements.',
      },
      {
        q: 'Is transparency preserved?',
        a: 'Yes. Transparent PNG and WebP artwork keeps its alpha channel by default, and you can also enable automatic backdrop removal for images on a solid background.',
      },
      {
        q: 'Can I edit the SVG in Illustrator, Inkscape, or Figma?',
        a: 'Yes. Image to SVG Converter groups shapes by colour inside clean <g> layers with fill-rule="evenodd" so holes, outlines, and colour groups open cleanly in any vector editor.',
      },
      {
        q: 'Is my artwork uploaded anywhere?',
        a: 'No. All colour clustering, segmentation, curve fitting, and export generation run locally in your browser using a background Web Worker.',
      },
    ],
  },

  'optimise-glb': {
    heading: 'How to compress a GLB file',
    intro: [
      'GLB Compressor shrinks a GLB or glTF model so it downloads and loads faster on the web, in game engines and in AR. It welds duplicate vertices, removes unused data, quantises vertex attributes, compresses geometry with Draco or Meshopt and can downscale and re-encode textures, all in one pass.',
      'Everything runs in your browser. Your model is never uploaded, so it works on unreleased and client work, and you can compare the result side by side with the original before you download it.',
    ],
    steps: [
      'Drop a .glb or .gltf file onto the page.',
      'Pick a preset, or choose Draco or Meshopt compression and a maximum texture size yourself.',
      'Check the before and after sizes and the side-by-side preview.',
      'Download the optimised GLB.',
    ],
    faqs: [
      {
        q: 'Should I use Draco or Meshopt?',
        a: 'Draco usually gives the smallest geometry, but decoding it costs some CPU time when the model loads. Meshopt files are often slightly larger but decode much faster and also compress animation data. Three.js, Babylon.js and model-viewer support both; check what your engine or platform supports before choosing.',
      },
      {
        q: 'Why is my GLB still large after compression?',
        a: 'In most models the textures, not the geometry, make up most of the file. Lowering the maximum texture size (for example from 4K to 2K or 1K) or switching to WebP or KTX2 textures usually saves far more than geometry compression alone.',
      },
      {
        q: 'Does optimising change how the model looks?',
        a: 'Welding, pruning and compression are designed to be visually lossless. Quantisation, texture downscaling and simplification trade a little detail for size, which is why the tool shows the original and the result side by side before you download.',
      },
      {
        q: 'Is my model uploaded anywhere?',
        a: 'No. The whole process runs locally in your browser, and the file never leaves your device.',
      },
    ],
  },

  'reduce-polys': {
    heading: 'How to reduce the polygon count of a 3D model',
    intro: [
      'Polygon Reducer lowers the triangle count of a GLB or glTF model while keeping its shape, so it renders faster in games, on mobile, in WebGL and in VR. It uses mesh simplification that can protect material boundaries, UV seams and normals, so textures stay where they belong.',
      'Choose a Light, Medium or Heavy preset or set your own target, then check the simplified mesh and its wireframe before downloading. It all runs in your browser, with nothing uploaded.',
    ],
    steps: [
      'Drop a .glb or .gltf model onto the page.',
      'Choose a preset or set a custom reduction target.',
      'Check the new triangle count and the wireframe preview.',
      'Download the reduced GLB.',
    ],
    faqs: [
      {
        q: 'How many polygons should a game model have?',
        a: 'It depends on the platform and how big the object appears on screen. As a rough guide, small props on mobile often sit in the hundreds to a few thousand triangles, and hero characters in the low tens of thousands. On desktop and console the budgets are much higher. Check your engine and target hardware rather than relying on one number.',
      },
      {
        q: 'Will reducing polygons break my textures?',
        a: 'Protecting UV seams and material boundaries keeps textures mapped correctly. Very heavy reductions can still soften fine detail, so compare the result with the original before you use it.',
      },
      {
        q: 'Does it work on animated or rigged models?',
        a: 'The simplifier can keep skinning data (joints and weights), morph targets and animations. Heavily reduced rigged meshes can deform less cleanly, so test the result in your engine.',
      },
      {
        q: 'What is the difference between reducing polys and generating LODs?',
        a: 'Polygon Reducer makes one lighter version of your model. Generate LODs makes several versions at different detail levels, so an engine can swap to a simpler one as the object moves further away.',
      },
    ],
  },

  'compress-textures': {
    heading: 'How to compress the textures in a 3D model',
    intro: [
      'GLB Texture Compressor resizes and re-encodes the textures inside a GLB or glTF model, which is usually the quickest way to make a model much smaller. Set a maximum size from 4K down to 256, and choose WebP, JPEG, PNG, AVIF or GPU-ready KTX2 (Basis ETC1S or UASTC).',
      'The model keeps its geometry and materials; only the images change. It runs in your browser, so nothing is uploaded.',
    ],
    steps: [
      'Drop a .glb or .gltf model onto the page.',
      'Choose a maximum texture size and an output format.',
      'Check the new file size and preview the result.',
      'Download the model with compressed textures.',
    ],
    faqs: [
      {
        q: 'What is KTX2 and when should I use it?',
        a: 'KTX2 with Basis Universal compression stays compressed in GPU memory, unlike JPEG, PNG and WebP, which the GPU has to unpack to full size. That means less video memory and faster loading on mobile and VR. ETC1S gives the smallest files; UASTC keeps more quality and suits normal maps.',
      },
      {
        q: 'WebP or JPEG?',
        a: 'WebP is usually smaller than JPEG at similar quality and supports transparency. Most modern engines and browsers accept WebP textures in glTF; if a target does not, use JPEG for colour maps and PNG where you need exact values.',
      },
      {
        q: 'What texture size should I use?',
        a: 'For mobile and the web, 1K or 2K is enough for most objects; keep 4K for large surfaces or hero assets seen up close. Halving the resolution cuts the pixel count to a quarter.',
      },
    ],
  },

  'generate-lods': {
    heading: 'How to generate LODs for a 3D model',
    intro: [
      'Generate LODs creates several levels of detail from one GLB or glTF model. Each level has fewer triangles than the last, so a game engine or 3D viewer can show a lighter mesh when the object is far away and keep the frame rate up.',
      'Pick a Standard, Aggressive or Minimal preset or set your own targets, preview each level, and download them individually or together as a ZIP. It runs in your browser with nothing uploaded.',
    ],
    steps: [
      'Drop a .glb or .gltf model onto the page.',
      'Choose a preset or set the reduction for each level.',
      'Preview each LOD and its triangle count.',
      'Download one level or all of them as a ZIP.',
    ],
    faqs: [
      {
        q: 'What are LODs?',
        a: 'Levels of detail (LODs) are simpler versions of the same model. LOD0 is the full-detail original; LOD1, LOD2 and so on have progressively fewer triangles and are shown as the object gets further from the camera.',
      },
      {
        q: 'How many LOD levels do I need?',
        a: 'Three or four levels is common for game assets. Small props may need only two, and very large or frequently repeated objects benefit from more.',
      },
      {
        q: 'How do I use the LODs in Unity, Unreal or Three.js?',
        a: 'Import each level into your engine and assign them to its LOD system: a LOD Group in Unity, the LOD settings on a static mesh in Unreal, or THREE.LOD in Three.js.',
      },
    ],
  },

  'convert-files': {
    heading: 'How to convert 3D model files',
    intro: [
      '3D Model Converter opens 24 3D model formats, including FBX, OBJ, DAE (Collada), STL, PLY, 3MF, 3DS and USD, and saves to 14, including GLB, glTF, OBJ, FBX, DAE, STL and 3MF. Use it to turn an FBX or OBJ into a GLB for the web, or to get a model into the format your engine or printer needs.',
      'Conversion runs in your browser, so files are never uploaded. It preserves mesh geometry, UV coordinates and embedded materials so you can move assets cleanly between Blender, Unity, Unreal Engine, Godot, Three.js and 3D slicers.',
    ],
    steps: [
      'Drop your model file onto the page (include any texture files it uses).',
      'Choose the output format.',
      'Download the converted file.',
    ],
    faqs: [
      {
        q: 'How do I convert FBX to GLB?',
        a: 'Drop the FBX file onto the page, choose GLB as the output and download. If the FBX references separate texture files, add those too so they are packed into the GLB.',
      },
      {
        q: 'Why are my textures missing after converting?',
        a: 'Formats such as OBJ and some FBX files keep textures as separate images. Include those image files when you convert, or the converted model will have no textures to embed.',
      },
      {
        q: 'Is GLB better than glTF?',
        a: 'They hold the same data. GLB packs the model, textures and buffers into one binary file, which is easier to share and load on the web; glTF keeps them as separate files.',
      },
    ],
  },

  '3d-model-viewer': {
    heading: 'How to view GLB, FBX, OBJ and STL files online',
    intro: [
      '3D Model Viewer is a free online viewer for GLB, glTF, FBX, OBJ and STL files. Drop a model onto the page and turn it round in 3D: orbit, zoom, switch on wireframe, and play every animation it carries. Rigged characters show their skeleton with one click.',
      'It runs entirely in your browser, so nothing is uploaded and there is nothing to install. OBJ files can come with their .mtl and textures, or as a ZIP, and FBX files keep their units, rig and animation clips.',
    ],
    steps: [
      'Drag and drop a .glb, .gltf, .fbx, .obj, .stl or .zip file onto the viewer, or click to choose one.',
      'Drag to orbit, scroll to zoom, and use Wireframe, Grid and Spin to look it over.',
      'Pick an animation from the list to play it, and press Bones to see the rig.',
    ],
    faqs: [
      { q: 'How do I open a GLB file online?', a: 'Drop the .glb onto the 3D Model Viewer. It opens straight away in your browser with its textures and animations, with no upload or account needed.' },
      { q: 'Can I view FBX animations without Blender or Maya?', a: 'Yes. Open the FBX in the viewer and pick a clip from the animation list to play it. Mixamo FBX files work too.' },
      { q: 'Can I see the skeleton or rig of a model?', a: 'Yes. For a rigged model the viewer shows a Bones button that draws the skeleton over the mesh, and the stats show how many bones it has.' },
      { q: 'Which formats does the viewer open?', a: 'GLB, glTF (with its .bin and textures, or as a ZIP), FBX, OBJ with .mtl and textures, and STL.' },
      { q: 'Is my model uploaded anywhere?', a: 'No. The file is read on your device and never leaves it.' },
    ],
  },

  'inspect-glb': {
    heading: 'How to inspect and debug a GLB file',
    intro: [
      'GLB Inspector opens a GLB or glTF model and shows everything inside it: the scene hierarchy, meshes, materials, textures, animations and how many bytes each part takes up. Use it to find out why a model is large, check a texture is using the right format, or debug a file before it goes into your game or website.',
      'You can also open .zip glTF packages and loose textures, including KTX2. It runs in your browser, so the file is never uploaded, and gives you a fast visual and technical check before running GLB Compressor, GLB Texture Compressor or Polygon Reducer.',
    ],
    steps: [
      'Drop a .glb, .gltf or .zip file onto the page.',
      'Browse the scene tree, meshes, materials and textures.',
      'Check the size breakdown to see what is taking up space.',
      'Open Names to replace labels like “Cube.001” with real ones, add search tags and download the renamed file.',
    ],
    faqs: [
      {
        q: 'How do I see what is making my GLB so big?',
        a: 'Open it and look at the size breakdown. Textures are usually the largest part; the tool shows each one with its resolution and format, so you can see which to compress or resize.',
      },
      {
        q: 'Can I check whether a GLB uses Draco, Meshopt or KTX2?',
        a: 'Yes. The inspector shows the glTF extensions a file uses, so you can see whether its geometry or textures are already compressed.',
      },
      {
        q: 'Can I view a GLB file without installing software?',
        a: 'Yes. Drop it onto the page to view and explore it in your browser, with no download or account needed.',
      },
    ],
  },

  'texture-resizer': {
    heading: 'How to resize textures for games and 3D',
    intro: [
      'Texture Resizer scales PNG, JPEG and WebP images to 4K, 2K, 1K, 512, 256 or 128 pixels, or to a custom size, and saves them as WebP, PNG or JPEG. Resize up to 40 textures at once, for example a whole PBR set, before you bring them into your engine or 3D app.',
      'When to use it: use Texture Resizer when preparing loose albedo, roughness, metallic, ambient occlusion or UI images for mobile, VR or web budgets where 4K source maps would waste VRAM. All resizing happens locally in your browser; nothing is uploaded.',
    ],
    steps: [
      'Drop up to 40 PNG, JPEG or WebP images onto the page.',
      'Pick a target size and output format.',
      'Download the resized textures.',
    ],
    faqs: [
      {
        q: 'Why should texture sizes be powers of two?',
        a: 'Sizes such as 512, 1024 and 2048 work best with mipmapping and GPU texture compression, and some older or mobile hardware requires them. The presets all use power-of-two sizes.',
      },
      {
        q: 'Which format should I save textures in?',
        a: 'WebP is usually the smallest and supports transparency. Use PNG for normal maps and other data textures where exact values matter, and JPEG where WebP is not supported.',
      },
      {
        q: 'Can I resize textures that are inside a GLB?',
        a: 'Texture Resizer works on image files. To resize the textures inside a GLB or glTF model, use GLB Texture Compressor instead.',
      },
      {
        q: 'Does it keep transparency on PNG and WebP icons?',
        a: 'Yes. Alpha channels are preserved when exporting to PNG or WebP so transparent decals, UI icons and foliage cutouts stay clean.',
      },
    ],
  },

  'glb-builder': {
    heading: 'How to combine GLB models into one scene',
    intro: [
      '3D Model Merger lets you place several GLB, glTF and FBX models on a ground plane, move, rotate and scale them, and export the arrangement as one merged GLB. Use it to assemble a scene, a level block-out or a product set without opening Blender.',
      'When to use it: reach for 3D Model Merger when you want to combine modular props, furniture pieces or kitbash parts into a single loadable scene file for Three.js, Unity, Unreal Engine or Godot. It runs in your browser, so your models are never uploaded.',
    ],
    steps: [
      'Drop the GLB, glTF or FBX models you want to combine.',
      'Arrange them on the ground plane.',
      'Export the scene as a single GLB.',
    ],
    faqs: [
      {
        q: 'How do I merge multiple GLB files into one?',
        a: 'Add all the models, position them where you want them, then export. The result is a single GLB containing every model in its placed position.',
      },
      {
        q: 'Can I combine FBX and GLB models?',
        a: 'Yes. FBX files are converted on the way in, so you can mix them with GLB and glTF models and export one GLB.',
      },
      {
        q: 'Will the merged file be large?',
        a: 'It is roughly the size of the models added together. Run the result through GLB Compressor or GLB Texture Compressor to make it smaller.',
      },
      {
        q: 'Can I adjust scale and rotation of each prop before merging?',
        a: 'Yes. Select any placed model on the ground plane to move, rotate or scale it until the layout looks right, then export the combined GLB.',
      },
    ],
  },

  'model-to-iso-sprites': {
    heading: 'How to turn a 3D model into isometric game sprites',
    intro: [
      'Model to Iso Sprites renders a GLB, glTF or FBX model with a true 2:1 isometric camera (45° turn, atan(½) tilt) at a fixed scale, so every character, prop and building you make with the same preset matches on the grid.',
      'Every frame shares one base point: the pixel that sits on the tile centre. You get a sprite sheet PNG, a JSON atlas with frames, anchors and an animations index, and optionally every frame as its own PNG in a ZIP. Everything runs in your browser.',
    ],
    steps: [
      'Drop a model (or try the sample robot) and check its height in metres.',
      'Pick a project preset (64, 128 or 256 px tiles) and 8, 4 or 1 directions.',
      'Tick the animations to include, pick 8, 12 or 24 fps and keep "Play in place" on for walk and run cycles.',
      'Choose a style (clean outline, soft, or pixel art), check the preview next to the reference person and crate, then make the sprites.',
    ],
    faqs: [
      {
        q: 'Why do my sprites from different models line up?',
        a: 'The camera angle and the pixels per metre come from the project preset, not from the model, and the base point is always the tile centre under the model. Use the same preset for every asset in a game.',
      },
      {
        q: 'What does loop-safe mean?',
        a: 'The last frame of a looping clip is the same pose as the first. Loop-safe leaves it out so the animation does not stutter when it wraps round.',
      },
      {
        q: 'Which directions do 4 directions give me?',
        a: 'The four diagonals (NE, SE, SW, NW), because in 2:1 isometric those run along the tile grid. Your engine can mirror SE/SW for E/W if you need eight.',
      },
      {
        q: 'How do I use the JSON in my engine?',
        a: 'Each frame lists its rectangle on the sheet and its anchor (the base point in pixels) and pivot (the same point from 0 to 1). The animations block lists the frame names for each clip and direction, with the fps.',
      },
    ],
  },
  'character-workshop': {
    heading: 'How to prepare a 3D character for a Three.js game',
    intro: [
      '3D Character Previewer loads a GLB, glTF or FBX character, shows its skeleton and animation clips, checks it for common problems and exports a GLB with the clips you choose. OBJ, STL, PLY and 3MF files load as static meshes; Collada and USDZ support is experimental.',
      'Everything runs in your browser and your original file is never changed. After every export the tool reloads the new GLB and compares it with the original, so you can see that the skeleton, triangles and clips survived.',
    ],
    steps: [
      'Drop a character file (for glTF, OBJ or FBX with separate textures, drop all the files together).',
      'Play, scrub and loop its clips, and check the Idle, Walk, Run, Sit, Type, Wave and Think categories.',
      'Fix scale or orientation in Settings if needed, and read the validation results.',
      'Choose the clips to keep and export a GLB.',
    ],
    faqs: [
      {
        q: 'Can it convert FBX to GLB?',
        a: 'Yes, using the three.js FBX loader and glTF exporter. Meshes, skeletons, skin weights, embedded clips and textures are kept; FBX Phong materials are approximated as PBR materials, and the tool says so before you export.',
      },
      {
        q: 'Why does my category say "Animation not available"?',
        a: 'Clips are only matched by name, so a walk cycle is never labelled as typing. Import an animation pack that uses the same bone names (for example Mixamo clips downloaded without skin), or assign a clip you know is right.',
      },
      {
        q: 'Does passing validation mean my character is game ready?',
        a: 'No. It means none of the problems the tool can detect were found. Always test the character in your own game.',
      },
      {
        q: 'Can I open .blend files?',
        a: 'Not in the browser. In Blender use File, Export, glTF 2.0 (.glb) with Animation ticked, then load the GLB here.',
      },
    ],
  },
  'character-factory': {
    heading: 'How to make a rigged, animated game character',
    intro: [
      'AI 3D Character Generator turns a picture or a description into a 3D character with AI, rigs it and animates it. The Standard Model tab makes single objects such as props and furniture.',
    ],
    stepTitles: ['Describe it', 'Choose a pack and pay', 'Download it'],
    steps: [
      'Sign in, then add a picture or type a description. A character standing in a T-pose or A-pose with empty hands works best.',
      'Choose Starter (£2) or Game Ready (£3), tick the box and pay. Making it takes a few minutes; you can close the page and come back.',
      'Watch it move, then download the files or everything in one ZIP.',
    ],
    faqs: [
      {
        q: 'What do I get?',
        a: 'Starter: a rigged character with idle, walk and run, as GLB. Game Ready: eight animations, GLB and FBX, pixel and isometric sprite sheets and GIFs. A Starter character can be upgraded for £1 within 3 days.',
      },
      {
        q: 'What if it fails?',
        a: 'Run the failed step again at no charge, or take your money back from the same screen.',
      },
      {
        q: 'Is my picture uploaded?',
        a: 'Yes. It goes to our server and to Meshy, which makes the model. See the privacy page.',
      },
    ],
  },
  'palm-bake': {
    heading: 'How to attach props to bone sockets and bake a character GLB',
    intro: [
      'Weapon Attach & Bake detects your character’s hand and back bones, lets you pick a built-in starter prop or upload your own GLB, and previews it live while your character’s animations play.',
      'Before export it re-parses the baked GLB round-trip to verify the socket node, then gives you a binary GLB or a ZIP bundle with a bake manifest.',
    ],
    steps: [
      'Use the sample character or drop your own rigged GLB, glTF or FBX character.',
      'Pick the target bone from the rig list, or hit auto-detect to bind the best palm match; rename the socket node if your engine expects a specific name.',
      'Attach starter props (longsword, staff, torch, lantern, buckler) or upload a custom GLB, then fine-tune with the gizmo (W/E/R) and grip presets.',
      'Hit Verify to check the bake, then Bake & Export GLB or export a ZIP bundle with the socket manifest.',
    ],
    faqs: [
      {
        q: 'Does the attached prop move with the hand during animations?',
        a: 'Yes. The weapon is parented directly to the target hand bone in the glTF node hierarchy, so every animation clip drives it automatically.',
      },
      {
        q: 'What does the verify step check?',
        a: 'It re-loads the exported GLB from memory and confirms the mesh, bones, animation clips and the named socket node all survived the bake before you download.',
      },
    ],
  },
  'character-equipment-animator': {
    heading: 'How to rig, attach and animate equipment on a 3D character',
    intro: [
      'Character Equipment Animator combines a rigged character GLB with separate wearable or handheld equipment — backpacks, swords, shields, helmets, shoulder armour, pouches or capes — directly in your browser.',
      'Unrigged equipment gets its own bone skeleton automatically from visual rig points placed straight onto the mesh. Secondary motion (Sway or Bounce) is driven by a frame-rate-independent spring system and baked into standard glTF animation tracks so the exported GLB works independently in Three.js, Unity, Unreal, Godot and Blender.',
    ],
    steps: [
      'Import your rigged Character GLB and separate Equipment GLB (drag and drop onto either card, or start with the built-in samples).',
      'Click Add Rig Point to place amber markers directly on unrigged equipment, drag points with the 3D gizmo, and click Generate Rig to build the equipment skeleton and automatic vertex weights.',
      'Choose a target character bone (Spine, Chest, Hips, Left/Right Hand, Head, Left/Right Shoulder) and dial in position with 5mm–10mm precision.',
      'Select Static, Sway or Bounce, preview every detected character animation (Idle, Walk, Run, Jump, Fall, Land, Turns), and click Export GLB to download one combined animated GLB.',
    ],
    faqs: [
      {
        q: 'Does the secondary Sway or Bounce animation work outside the browser?',
        a: 'Yes. During export, the spring-damper simulation is sampled and baked into standard glTF position and quaternion keyframe tracks inside each selected AnimationClip — no runtime physics plugin is required.',
      },
      {
        q: 'What if my equipment GLB already has a skeleton?',
        a: 'Character Equipment Animator automatically detects and preserves existing equipment skeletons and skin weights instead of overwriting them.',
      },
      {
        q: 'Should I use Rigid or Flexible rigging?',
        a: 'Rigid equipment like swords, axes and helmets should use a single root point (Rigid attachment) so they never bend. Flexible gear like backpacks, capes and pouches benefit from 3–5 points for natural bounce and sway deformation.',
      },
    ],
  },
  retopolab: {
    heading: 'How to retopologise a 3D model into clean quads',
    intro: [
      'Auto Retopology turns a dense sculpt, scan or triangulated model into a clean quad mesh at the budget your engine needs, from a 500-quad mobile prop to a 20K-quad hero asset.',
      'It runs in your browser with WebAssembly, so your model is never uploaded. Compare the result against the original with a split view and a surface deviation heatmap before you export.',
    ],
    steps: [
      'Drop in a GLB, glTF or OBJ, or try one of the sample models along the top.',
      'Pick a game-engine budget or set a target quad count, then choose Organic (smooth loops) or Hard Surface (sharp creases).',
      'Press Remesh and check the result with Quad Wire, Split and Heatmap.',
      'Export a quad OBJ, a GLB and a JSON report of the before and after.',
    ],
    faqs: [
      { q: 'Is Auto Retopology free?', a: 'Yes. Remeshing and exporting are free and nothing is uploaded: it all runs in your browser.' },
      { q: 'Does it keep my UVs?', a: 'With Keep UVs on, it keeps UV seams intact while it regularises the mesh, and transfers attributes back onto the new surface.' },
      { q: 'Which files work?', a: 'GLB, glTF and OBJ. Export as a true quad OBJ (quads stay quads) or a triangulated GLB for game engines.' },
    ],
  },
  'merch-studio': {
    heading: 'How to make a t-shirt or merch mockup from your art',
    intro: [
      'Merch Mockup Generator puts your artwork on a heavyweight tee, fleece hoodie, twill cap, canvas tote, ceramic mug, phone case or poster, with real studio photography and live 3D models you can spin.',
      'Change the garment colour, move and scale the print, pick a backdrop and save a PNG of the mockup. It runs in your browser and your artwork is never uploaded.',
    ],
    steps: [
      'Pick a product along the top: T-Shirt, Hoodie, Cap, Tote, Mug, Case or Poster.',
      'Choose one of the designs or upload your own picture. A transparent PNG prints cleanest.',
      'Set the colour, then scale and move the print until it sits right. Switch between the photo views and 360° 3D.',
      'Press PNG to save the mockup for your shop, store page or social post.',
    ],
    faqs: [
      {
        q: 'Is Merch Mockup Generator free?',
        a: 'Yes. Making and saving mockups is free, with no sign-up. You can also order the merch itself from the studio.',
      },
      {
        q: 'What picture works best?',
        a: 'A transparent PNG at 2000 px or more. Solid backgrounds work too: the studio can cut a plain background away.',
      },
    ],
  },
  'iso-scene-builder': {
    heading: 'How to build an isometric scene from PNG sprites',
    intro: [
      'Isometric Map Builder keeps a bank of your isometric PNG and WebP objects and lets you drag them onto a 2:1 grid to lay out a level, a room or a promo shot. Objects snap to the tiles and sort their depth automatically, so whatever is lower on screen draws in front.',
      'Your bank and the current scene are saved in this browser, and nothing is uploaded. Export the scene as a PNG, as a layout.json for your game, or as a ZIP with both and every object image.',
    ],
    steps: [
      'Add transparent PNG or WebP objects to your bank. Sprites from Model to Iso Sprites or Sprite Sheet Splitter work well.',
      'Pick a tile width and a snap mode: tile centres, tile corners, half tiles or off.',
      'Drag objects onto the grid, or click one to drop it in the middle. Arrow keys nudge, F flips, and [ and ] change the layer.',
      'Check each object\'s ground point, the gold dot that sits on the tile. Detect from pixels finds it for you, or set it by hand.',
      'Turn the view with the rotate buttons, Q and E, or by right-dragging, and set the tilt under View Angle. The exports use the angle you see.',
      'Export a PNG at 0.5× to 2×, the layout JSON, or the scene ZIP.',
    ],
    faqs: [
      {
        q: 'How does it decide what is in front?',
        a: 'With auto depth on, the object whose ground point is lower on screen draws in front. Layers override that: an object on a higher layer always draws on top.',
      },
      {
        q: 'What is in layout.json?',
        a: 'Every placed object with its draw order, world and grid position, scale, flip and layer, so you can rebuild the scene in your engine.',
      },
      {
        q: 'Where are my objects kept?',
        a: 'In this browser on this device. They are not uploaded. In a private window the bank is not kept after you leave.',
      },
    ],
  },
  'alpha-cutout': {
    heading: 'How to split a sprite sheet and remove its background',
    intro: [
      'Sprite Sheet Splitter is a browser-local sprite sheet splitter, cutter and background remover. It lifts sprites, icons, badges and effects off solid or noisy backgrounds and slices any sheet into separate transparent PNG frames or a packed JSON atlas.',
      'Refine alpha edges with tolerance, softness, spill decontamination and manual erase/keep brushes, preview graphics on photorealistic apparel mockups, and export every frame in one ZIP — nothing is ever uploaded.',
    ],
    steps: [
      'Drop a PNG, JPG or WebP, or paste one with Ctrl+V.',
      'Choose how the background is removed: Smart flood for busy backgrounds, Colour to alpha for soft effects, Colour key for hard-edged sprites, or Existing alpha to clean up a PNG.',
      'Tidy the edges with alpha cut-off, speck removal and shrink or grow edge. Add edge padding so mipmaps don\'t show dark outlines.',
      'Split the sheet with Auto-detect or a grid of rows and columns, and click the thumbnails to include or skip each sprite.',
      'Touch up any pixels on the preview, then download the sprites as a ZIP.',
    ],
    faqs: [
      {
        q: 'Why is a gap inside my sprite still filled?',
        a: 'Smart flood clears the background from the image border inwards, so an enclosed gap, like the space between an arm and a body, needs a seed. Choose Pick in the touch-up tools and click the gap.',
      },
      {
        q: 'Auto-detect missed or merged a sprite. What now?',
        a: 'Use the Sprite box tool (B) and drag around the piece. Lower Merge gap to separate pieces that were joined, or raise it to join pieces that belong together.',
      },
      {
        q: 'Why do my sprites get dark outlines in the engine?',
        a: 'Fully clear pixels still carry a colour, and mipmapping blends it into the edge. Turn on edge padding on export so the clear pixels take the sprite\'s edge colour.',
      },
    ],
  },
  'line-studio': {
    heading: 'How to clean up line art and colouring pages',
    intro: [
      'Line Studio takes a scan or drawing, removes the white background and redraws rough, broken lines smooth at the weight you choose. It is made for colouring book pages and fine line art.',
      'Export a transparent PNG, a traced SVG that scales to any size, or both in a ZIP. Processing stays in your browser.',
    ],
    steps: [
      'Drop a PNG, WebP or JPG, or paste one with Ctrl+V.',
      'Set the white tolerance and edge softness so the paper disappears and the lines stay.',
      'Turn on line enhancement and choose 3 weights (fine, medium and bold) or 1 weight for every line. Keep solid black areas and join small breaks if you need them.',
      'Drag a box over any lettering so it keeps its original lines.',
      'Check the result on light and dark backgrounds, then download the PNG, the SVG, or both as a ZIP.',
    ],
    faqs: [
      {
        q: 'Why did some letters change shape?',
        a: 'Redrawn lines can close small gaps, so an "a" may turn into an "o". Drag a box over the text to mark it as lettering, and it stays as drawn.',
      },
      {
        q: 'Should I use traced vectors or image in SVG?',
        a: 'Traced vectors scale sharply to any size and suit logos, icons and flat game art. Image in SVG wraps a pixel-perfect copy, which is better for painterly sprites and photos.',
      },
    ],
  },

  'xcassets-generator': {
    heading: 'How to build an Xcode asset catalog from images',
    intro: [
      'XCAssets Generator turns a folder of SVGs and PNGs into a ready-to-drop Assets.xcassets catalog for Xcode. Every image is exported at @1x, @2x and @3x, and pairs can be wired up as Light/Dark variants.',
      'It writes the Contents.json files for you and includes SwiftUI and UIKit code snippets, so adding the catalog to an app is a drag and drop. When to use it: use XCAssets Generator whenever you are adding new UI icons, badges or illustrations to an iOS or macOS project and want clean Retina slices without manually creating folders and JSON metadata. The conversion runs entirely in your browser.',
    ],
    steps: [
      'Drop in the SVG or PNG images you want in the catalog.',
      'Set any dark-mode pairs and image names.',
      'Download the ZIP with the Assets.xcassets folder and code snippets.',
      'Drag the catalog into your Xcode project.',
    ],
    faqs: [
      {
        q: 'Which image formats can I use as input?',
        a: 'SVG for vectors, and PNG for bitmaps. Both are converted to the three retina scales automatically.',
      },
      {
        q: 'Does it support Dark Mode?',
        a: 'Yes. Give a dark variant of an image and the tool wires the pair up in Contents.json so iOS picks the right one automatically.',
      },
      {
        q: 'Are SwiftUI and UIKit usage snippets included?',
        a: 'Yes. The downloaded ZIP includes ready-to-copy SwiftUI Image and UIKit UIImage snippets matching your asset names.',
      },
    ],
  },

  'asset-pipeline': {
    heading: 'How to batch-optimise a folder of 3D models',
    intro: [
      'Batch 3D Optimiser takes a whole folder of GLB, glTF or FBX models and runs the same optimisations on all of them: polygon reduction, texture resizing, KTX2 or WebP compression, and LOD chains.',
      'Set budgets once and every model is checked against them. You get one ZIP with the optimised models, LOD variants, a manifest and a per-file report, so you can see exactly what changed. When to use it: use Batch 3D Optimiser whenever you have a pack of props, marketplace models or AI-generated assets that all need the same triangle cap, texture resolution and validation before importing into Unity, Unreal, Godot or Three.js. Everything runs locally in your browser.',
    ],
    steps: [
      'Drop in a folder of GLB or glTF models (FBX is converted in the browser).',
      'Choose the optimisations: poly reduction, texture size, KTX2/WebP, LODs.',
      'Set any triangle or texture-memory budgets.',
      'Download the ZIP with every optimised model, LODs and the report.',
    ],
    faqs: [
      {
        q: 'How many files can I run at once?',
        a: 'It depends on your device memory, but folders of tens of models are normal. Files are processed one at a time so memory stays under control.',
      },
      {
        q: 'What is in the ZIP?',
        a: 'An optimised GLB per model, optional LOD0–LOD3 files, a manifest listing what was done, and a per-file validation report.',
      },
      {
        q: 'Does it protect rigged characters and morph targets?',
        a: 'Yes. Skinned meshes, skeletons, animation clips and morph targets are detected and handled safely so animated assets stay intact.',
      },
    ],
  },

  'ktx2-texture-encoder': {
    heading: 'How to convert textures to KTX2',
    intro: [
      'PNG to KTX2 Converter converts PNG, JPEG and WebP images — or the textures inside a GLB — into KTX2, the GPU-compressed format behind Basis Universal. KTX2 textures stay compressed in VRAM, so they use a fraction of the memory of PNG and load faster on phones, standalone VR and the web.',
      'Choose ETC1S for the smallest files or UASTC when you need higher quality. Mipmaps are generated for you, batches come out as one ZIP, and the encoding runs entirely in your browser. When to use it: use PNG to KTX2 Converter whenever mobile Safari, Android phones or Meta Quest headsets run low on GPU texture memory from standard PNG or JPEG maps.',
    ],
    steps: [
      'Drop in PNG, JPEG or WebP files, or a GLB whose textures you want converted.',
      'Choose ETC1S or UASTC, the quality, and whether to generate mipmaps.',
      'Check the preview and the size saving.',
      'Download the KTX2 files (or the re-encoded GLB) as a ZIP.',
    ],
    faqs: [
      {
        q: 'ETC1S or UASTC?',
        a: 'ETC1S gives the smallest files and is right for most game textures. UASTC is higher quality and larger — use it for normal maps or hero assets where ETC1S banding would show.',
      },
      {
        q: 'Which engines read KTX2?',
        a: 'Three.js, Babylon.js, Unity (with a plugin), Unreal, Godot 4 and model-viewer all load KTX2 through the Basis Universal transcoder.',
      },
      {
        q: 'Does KTX2 reduce GPU memory as well as file size?',
        a: 'Yes. Unlike PNG, JPEG or WebP — which decompress to full RGBA bitmaps in VRAM — KTX2 transcodes directly into compressed GPU formats such as ASTC, BC7 or ETC2.',
      },
    ],
  },

  'strip-animations': {
    heading: 'How to remove animations from a GLB or FBX',
    intro: [
      'Remove Animations lists every animation clip inside a GLB or glTF model, so you can see what you actually have — including empty or duplicate clips that quietly add file size — and remove the ones you don’t need.',
      'Tick the clips to keep, download a smaller model with just those animations, and nothing is uploaded in the process. FBX files are converted to GLB in your browser first. When to use it: use Remove Animations when a character pack or marketplace download carries dozens of unused takes, test clips or static poses that inflate your web or mobile build.',
    ],
    steps: [
      'Drop a GLB or glTF file onto the page (FBX is converted in the browser).',
      'Review the list of animation clips and their durations.',
      'Tick the clips you want to keep and remove the rest.',
      'Download the smaller GLB.',
    ],
    faqs: [
      {
        q: 'Why remove animations at all?',
        a: 'Every clip carries keyframe data, so unused animations — “idle” backups, duplicates, baked 60 fps curves — can add megabytes. Removing them is often the quickest way to shrink a character model.',
      },
      {
        q: 'Does removing clips break the rig?',
        a: 'No. The skeleton and skinning stay exactly as they are; only animation tracks are removed.',
      },
      {
        q: 'Can I keep some clips and remove only the ones I do not need?',
        a: 'Yes. Tick each clip you want to keep in the list and Remove Animations writes a clean GLB containing only those selected clips.',
      },
    ],
  },

  'animation-optimiser': {
    heading: 'How to shrink animation data in a GLB',
    intro: [
      'Animation Compressor reduces the size of the animation data in a GLB or glTF by removing redundant keyframes. Exporters often bake a keyframe at every frame; this tool keeps the motion but drops the keys the curves don’t need.',
      'A lossless mode removes only mathematically redundant keys, and stronger presets trade a tiny amount of precision for a much smaller file. You can compare before and after and see how much each clip saves. When to use it: use Animation Compressor on multi-clip characters or baked 60 fps Mixamo and Blender exports where animation buffers add megabytes to your GLB. Runs locally in your browser.',
    ],
    steps: [
      'Drop a GLB or glTF file onto the page (FBX is converted in the browser).',
      'Choose lossless or a preset strength.',
      'Compare the animation before and after, and check the per-clip savings.',
      'Download the smaller GLB.',
    ],
    faqs: [
      {
        q: 'How much smaller will my animation be?',
        a: 'Baked 60 fps clips often shrink by 50–90% with no visible change. Static-pose clips can shrink to almost nothing.',
      },
      {
        q: 'What does the lossless mode do?',
        a: 'It removes only keyframes whose value can be reproduced exactly by the remaining keys’ interpolation, so the motion is bit-identical.',
      },
      {
        q: 'Will it change my clip names or timing?',
        a: 'No. Every animation clip keeps its original name, duration and loop timing — only redundant intermediate keyframes are pruned, leaving your skeleton and skin weights untouched.',
      },
    ],
  },

  'pack-pbr': {
    heading: 'How to pack PBR textures into one ORM map',
    intro: [
      'Pack PBR combines ambient occlusion, roughness and metallic maps into a single channel-packed ORM texture — or a Unity HDRP mask map — so a material needs one texture instead of three.',
      'It can also generate a full PBR map set (albedo, normal, roughness, AO and metallic) from a single surface photo, which is handy for quick materials from reference images. When to use it: use Pack PBR whenever you want to cut texture-sampler overhead in glTF, Three.js, Godot, Unreal or Unity HDRP without opening an image editor. Everything runs in your browser.',
    ],
    steps: [
      'Drop in your AO, roughness and metallic images — or one surface photo to generate a full set from.',
      'Choose the channel layout (glTF ORM or Unity HDRP mask).',
      'Check the packed preview on a material.',
      'Download the packed texture.',
    ],
    faqs: [
      {
        q: 'What is an ORM texture?',
        a: 'One image where red = ambient occlusion, green = roughness and blue = metallic — the channel layout glTF and most engines expect. It saves memory and draw calls versus three separate maps.',
      },
      {
        q: 'Which channel order does Unity HDRP use?',
        a: 'HDRP’s mask map is R = metallic, G = ambient occlusion, B = detail mask, A = smoothness. The tool packs in that order when you pick the HDRP layout.',
      },
      {
        q: 'What if I am missing one of the three maps?',
        a: 'Pack PBR fills any missing channel cleanly (for example full white for ambient occlusion or zero for non-metallic surfaces) so the packed texture still renders predictably.',
      },
    ],
  },

  'motion-forge': {
    heading: 'How to animate a GLB model in the browser',
    intro: [
      'GLB Spin (Motion Forge) adds simple animations to any part of a GLB or FBX model: spin, bounce, pulse, sway, orbit and more, driven by presets or your own keyframes. It is the quick way to make a static prop move for a game, a web viewer or a turntable.',
      'Pick a node, choose a motion, set the speed and range, then export a GLB with the animation baked in. When to use it: use GLB Spin when you want floating pickups, rotating coins, spinning fans, swaying signs or product turntables ready for Three.js, Unity, Godot or Unreal without setting up an animation timeline in Blender. Nothing is uploaded.',
    ],
    steps: [
      'Drop a GLB or FBX model onto the page.',
      'Pick the part of the model to animate and choose a motion preset.',
      'Set the speed, range and easing — or add your own keyframes.',
      'Preview it, then export the animated GLB.',
    ],
    faqs: [
      {
        q: 'Does it animate the whole model or one part?',
        a: 'Either. You choose the node to animate, so you can spin just a radar dish on a static vehicle, or move the whole model.',
      },
      {
        q: 'Can it animate a rigged character?',
        a: 'It adds new animation clips alongside existing ones rather than editing a rig, so existing character clips are preserved.',
      },
      {
        q: 'Will the exported animation loop smoothly in Three.js, Unity or Godot?',
        a: 'Yes. Motion presets generate clean looping glTF animation tracks that play back continuously in standard web viewers and game engines.',
      },
    ],
  },

  'model-splitter': {
    heading: 'How to split a 3D model into separate files',
    intro: [
      'Model Splitter breaks a GLB, glTF, FBX or OBJ model into its loose parts, materials or objects and exports each as its own GLB or glTF file — handy for turning one downloaded scene into individual props.',
      'You can set each part’s pivot, and rigs and animations that belong to a part come with it. The split runs entirely in your browser.',
      'When to use it: reach for Model Splitter when you download a kitbash pack, environment diorama or multi-prop marketplace file that ships as one combined mesh and you need each crate, weapon, tree or modular wall as a standalone GLB with its own centred or ground-level pivot for Unity, Unreal, Godot or Three.js.',
    ],
    steps: [
      'Drop a GLB, glTF, FBX or OBJ file onto the page.',
      'Choose to split by loose parts, by material or by object.',
      'Set each part’s pivot if you need a specific origin.',
      'Download the parts as separate GLB files.',
    ],
    faqs: [
      {
        q: 'Will characters keep their skeleton?',
        a: 'Yes. If a skinned mesh and its bones are split into the same output, the rig and its animations come along.',
      },
      {
        q: 'Can I get OBJ files out?',
        a: 'The split output is GLB or glTF. Run the parts through 3D Model Converter if you need another format.',
      },
      {
        q: 'What is the difference between splitting by loose parts, by material and by object?',
        a: 'By object follows the scene-graph nodes already in the file; by material separates geometry sharing each material slot; by loose parts separates disconnected mesh islands even if they were merged into a single object.',
      },
      {
        q: 'Why does setting each part’s pivot matter?',
        a: 'Props extracted from a large scene often sit metres away from the world origin (0, 0, 0). Re-centring each part’s pivot or placing it at the base makes placing and rotating the prop in a game engine much easier.',
      },
    ],
  },

  'mobile-ready-checker': {
    heading: 'How to check if a GLB is ready for mobile and VR',
    intro: [
      'Mobile Poly Budget Checker scores a GLB or FBX model against budgets for mobile games, standalone VR headsets and web 3D viewers: triangle count, texture memory and draw calls.',
      'Instead of just a pass or fail, each problem links to the Asset Bench tool that fixes it — so a heavy-texture warning links to GLB Texture Compressor, and too many triangles links to Polygon Reducer. When to use it: run Mobile Poly Budget Checker as your first check on any freshly exported, purchased or AI-generated 3D model so you know immediately what to fix before shipping to iOS, Android, Meta Quest or WebGL. The check runs locally in your browser.',
    ],
    steps: [
      'Drop a GLB or glTF model onto the page (FBX is converted in the browser).',
      'Pick the target platform: mobile game, standalone VR or web.',
      'Read the score and the list of budget problems.',
      'Follow a problem’s link to the tool that fixes it.',
    ],
    faqs: [
      {
        q: 'What budgets does it use?',
        a: 'Rough platform guides: for example mid-range phone games around 100k–300k triangles per scene, standalone VR (Quest-class) well under that, and web viewers even lighter. Exact numbers are shown with each budget.',
      },
      {
        q: 'Does the checker fix anything itself?',
        a: 'No — it diagnoses. Each finding links to the Asset Bench tool that fixes that specific problem.',
      },
      {
        q: 'Can I run the same mobile check from the Cloud API or VS Code?',
        a: 'Yes. POST /api/v1/check scores any GLB against phone, Quest and web budgets for free and does not consume paid API operations.',
      },
    ],
  },

  'asset-compare': {
    heading: 'How to compare two 3D models side by side',
    intro: [
      'Compare 3D Models shows two GLB or FBX models side by side — or overlaid with a slider — and diffs them stat by stat: triangles, materials, textures, animations and file size.',
      'The classic use is checking an optimised model against its original before shipping, but it is just as useful for spotting what changed between two versions of an asset. Runs in your browser with nothing uploaded.',
      'When to use it: open Compare 3D Models right after running Polygon Reducer, GLB Texture Compressor, GLB Compressor or Generate LODs so you can verify that silhouettes, normal-map shading and texture detail held up before replacing the original file in your project.',
    ],
    steps: [
      'Drop in the first model, then the second.',
      'Choose side-by-side or slider overlay.',
      'Read the stat diff: triangles, textures, materials, animations, bytes.',
      'Switch each viewport between shaded and wireframe.',
    ],
    faqs: [
      {
        q: 'What can I use it for?',
        a: 'Checking an optimised model against its original, comparing LODs, or seeing what changed between two versions of an asset.',
      },
      {
        q: 'Can it compare FBX files?',
        a: 'Yes. FBX files are converted to GLB in your browser first, then compared like any other model.',
      },
      {
        q: 'What is the advantage of slider overlay mode over side-by-side view?',
        a: 'Slider overlay locks both models to the exact same camera angle and position, making subtle shading shifts, UV stretching or silhouette differences immediately visible as you drag the divider.',
      },
      {
        q: 'Can I inspect topology differences in wireframe?',
        a: 'Yes. Both viewports let you toggle wireframe shading so you can compare how polygon reduction or LOD generation simplified the mesh.',
      },
    ],
  },

  'asset-report': {
    heading: 'How to audit a library of 3D models',
    intro: [
      '3D Model Audit Report audits a whole folder of GLB and glTF models at once: for every asset it checks platform budgets and common problems, scores it, and captures a thumbnail.',
      'The results export as CSV or JSON for spreadsheets and pipelines, or print as a PDF to share. FBX files are converted in your browser. Nothing is uploaded.',
      'When to use it: use 3D Model Audit Report before a milestone build, store submission or client handover when you need a single spreadsheet or PDF showing which models in a folder exceed triangle, draw-call or texture-memory budgets and which ones are already safe to ship.',
    ],
    steps: [
      'Drop in a folder of GLB or glTF models.',
      'Wait while each model is scanned, scored and photographed.',
      'Sort by score to find the worst offenders.',
      'Export the audit as CSV, JSON or a printable PDF.',
    ],
    faqs: [
      {
        q: 'What does the score mean?',
        a: 'A 0–100 summary of how well the model fits common platform budgets and how many problems it has. Sort by it to find the assets that most need work.',
      },
      {
        q: 'Can I give the report to someone else?',
        a: 'Yes. Export CSV or JSON for a spreadsheet, or print the page as a PDF to share.',
      },
      {
        q: 'Does 3D Model Audit Report modify my original files?',
        a: 'No. It is strictly read-only — it inspects each model in memory, records its stats and thumbnail, and leaves every file on disk untouched.',
      },
      {
        q: 'Can I include FBX files in the same audit folder?',
        a: 'Yes. FBX models dropped into the folder are converted to GLB locally in your browser so they can be scored alongside your GLB and glTF assets.',
      },
    ],
  },

  'rig-inspector': {
    heading: 'How to check a character rig in the browser',
    intro: [
      '3D Rig Checker opens a GLB or glTF character and shows its bone hierarchy, joint weights and skinning, so you can spot rig problems before an engine does.',
      'It flags unweighted vertices, mis-normalised weights and duplicate joint names — the three most common causes of a character rendering oddly or animating wrongly. FBX is converted in your browser.',
      'When to use it: run 3D Rig Checker on any freshly auto-rigged, outsourced or marketplace character before setting up animation retargeting in Unity Humanoid, Unreal Engine or Godot. Catching duplicate bone names or zero-weight vertices up front prevents hours of debugging deformed limbs in-engine.',
    ],
    steps: [
      'Drop a GLB or glTF character onto the page (FBX is converted in the browser).',
      'Browse the bone hierarchy and select joints to see their weights.',
      'Check the automatic findings: unweighted vertices, weight sums, duplicate names.',
      'Fix the problems in your DCC tool, or use the report as a checklist.',
    ],
    faqs: [
      {
        q: 'What are unweighted vertices?',
        a: 'Vertices no bone influences, so they stay at their bind pose position no matter how the skeleton moves — a common cause of stretched or frozen patches on an animated character.',
      },
      {
        q: 'Can it fix the rig?',
        a: 'No — it diagnoses. Normalising weights and naming fixes are done in your DCC tool; the report tells you exactly where the problems are.',
      },
      {
        q: 'Why do mis-normalised skin weights matter?',
        a: 'A vertex’s bone weights should sum to 1.0. If they sum to significantly more or less than 1.0, parts of the mesh can shrink, balloon or shear during skeletal animation.',
      },
      {
        q: 'Why are duplicate joint names flagged?',
        a: 'Many glTF and game-engine animation systems bind tracks to bones by name. Two joints sharing the same name can cause animation channels to drive the wrong bone.',
      },
    ],
  },

  'animation-inspector': {
    heading: 'How to preview animation clips in a GLB',
    intro: [
      'GLB & FBX Animation Viewer plays and scrubs every animation clip in a GLB or glTF model, so you can see what an asset actually contains before importing it into an engine.',
      'For each clip you can view the curves on any node and check whether the clip loops cleanly — with flags for empty tracks and other common animation issues. FBX is converted in your browser.',
      'When to use it: open GLB & FBX Animation Viewer when you receive an animated character or mechanical prop and want to verify clip names, durations, loop continuity and per-bone curves without launching Unity, Unreal or Blender.',
    ],
    steps: [
      'Drop a GLB or glTF file onto the page (FBX is converted in the browser).',
      'Pick a clip and play or scrub it.',
      'Select a node to see its animation curves.',
      'Check the loop test and the issue list.',
    ],
    faqs: [
      {
        q: 'What does the loop test check?',
        a: 'Whether the first and last keyframes of each animated property match, so the clip plays without a pop when it repeats.',
      },
      {
        q: 'What are empty tracks?',
        a: 'Animation channels that target nothing or animate no actual change. They are common in exported files and just add size.',
      },
      {
        q: 'Can I scrub frame by frame to inspect a specific pose?',
        a: 'Yes. Pause playback and drag the timeline scrubber to examine any exact timestamp alongside the node’s translation, rotation and scale curves.',
      },
      {
        q: 'What should I do if I find unused or bloated clips?',
        a: 'Use Remove Animations to delete unwanted clips, or Animation Compressor to remove redundant keyframes from clips you want to keep.',
      },
    ],
  },

  'thumbnail-maker': {
    heading: 'How to render thumbnails for 3D models',
    intro: [
      '3D Thumbnail Generator renders preview images for a batch of GLB, glTF and FBX models: one PNG per model, a sprite sheet, or a printable asset catalogue, all from the same camera settings so a set looks consistent.',
      'Choose the camera angle, background and size once, and every render matches. It is free, runs in your browser, and no model is uploaded.',
      'When to use it: use 3D Thumbnail Generator whenever you need uniform inventory icons for a game UI, store-page preview grids for an asset pack, or a visual contact sheet of a 3D library so teammates can browse models without opening each GLB individually.',
    ],
    steps: [
      'Drop in one model or a whole batch.',
      'Set the camera angle, lighting, background and output size.',
      'Check the previews — re-render any that need a tweak.',
      'Download PNGs, a sprite sheet or a printable catalogue.',
      'Selling it? Press “Write from this view” in Shop Listing Writer to draft a title, description and tags.',
    ],
    faqs: [
      {
        q: 'Is it really free?',
        a: 'Yes — 3D Thumbnail Generator has no download limit and no unlock, unlike most tools on the site.',
      },
      {
        q: 'What can the sprite sheet be used for?',
        a: 'Anything that wants a grid of previews: asset store pages, project documentation, or an in-game item browser.',
      },
      {
        q: 'Can I render thumbnails with a transparent background?',
        a: 'Yes. You can choose a transparent background for PNG icons and game UI slots, or a solid studio colour for catalogues and documentation.',
      },
      {
        q: 'Will every model in a batch use the same camera angle and lighting?',
        a: 'Yes. Once you set the framing, angle, lighting and output resolution, 3D Thumbnail Generator applies those exact settings across every model in the batch.',
      },
    ],
  },

  'app-icon-generator': {
    heading: 'How to make app icons for iOS, Android and game UI',
    intro: [
      'iOS App Icon Generator turns one 1024 × 1024 artwork into a full icon set. Frame it in a squircle, rounded, circle or shield mask, add a background, a border, a badge or a gloss, and preview it on a home screen, a store page, a game inventory and a watch face.',
      'If you have no artwork yet, it can write a prompt for Midjourney, DALL·E or Flux. When to use it: use iOS App Icon Generator whenever you are shipping an iOS app, Android game or inventory UI and want every required icon resolution plus Contents.json packaged in one browser-built ZIP.',
    ],
    steps: [
      'Upload your icon (PNG, JPG, SVG or WebP), paste it, or pick a sample. No artwork yet? Describe your app in the AI Prompt Crafter and copy the prompt.',
      'Choose the mask shape, then set the padding, subject scale and position.',
      'Set the background style, border, badge and gloss.',
      'Check the live previews, then export the complete package as a ZIP.',
    ],
    faqs: [
      {
        q: 'What is in the ZIP?',
        a: 'An Xcode AppIcon.appiconset, Android mipmaps and store icons, a game UI sprite sheet and the master 1024 × 1024 PNG.',
      },
      {
        q: 'Does the prompt crafter make the image?',
        a: 'No. It writes a prompt for you to paste into your image generator. Upload the result here to frame and export it.',
      },
    ],
  },

  'fbx-retarget-animation': {
    heading: 'How to retarget animations onto any rigged character',
    intro: [
      'Retarget Baker takes animations made for one skeleton — such as Mixamo FBX clips, motion-capture BVH files, VRM/VRMA animations or an animation pack in a ZIP — and bakes them directly onto your own character’s existing bones.',
      'Your character’s mesh, skin weights and bone names are never changed; the retargeted clips are simply added. It detects bones by skeleton shape and confirms them by name, automatically lines up T-pose and A-pose rest differences, scales hip movement by leg length, and runs 100% locally in your browser.',
    ],
    steps: [
      'Drop your rigged character (.glb, .gltf, .fbx, .vrm or .dae) into Step 1. Check the detected hips and choose which existing clips to keep.',
      'Drop one or more animation files (.fbx, .glb, .bvh, .vrma, .dae or a .zip pack) into Step 2. Preview any clip side by side with the amber source skeleton on the grid.',
      'Open Advanced options only if you need to switch root motion to In Place, enable two-bone leg IK foot locking, keep hands on target, or override a bone in the mapping table.',
      'Download one combined GLB or FBX with every clip (Idle sorted first), or export a lightweight motion-only GLB per clip.',
    ],
    faqs: [
      {
        q: 'Why do T-pose animations usually look wrong on an A-pose character, and how does Retarget Baker fix it?',
        a: 'When a character is modelled with its arms angled down at 45° (A-pose) and plays an animation recorded from a horizontal T-pose without rest-pose alignment, the arms swing 45° too low and clip into the hips. Retarget Baker turns each target bone at rest to point the way the source bone pointed at rest before applying the world-space rotation change, so T-pose clips play cleanly on A-pose characters.',
      },
      {
        q: 'Does it work when the bone names are completely different (like Mixamo to Character Creator, Unreal, Meshy or Bone.001)?',
        a: 'Yes. Retarget Baker maps the skeleton by its 3D shape first — finding the hips where the two leg chains and the spine meet (such as CC_Base_Hip rather than CC_Base_Pelvis), the feet at the lowest leaves, the hands where finger chains split, and left/right from the direction the toes point — and then confirms with bone names or VRM humanoid labels.',
      },
      {
        q: 'What if my character has a -90° rotation and 0.01 scale on its Armature node?',
        a: 'Blender, Mixamo and Meshy exports often carry a -90° X rotation and 0.01 centimetre scale on the parent Armature node. Retarget Baker recovers local bone positions and rotations through the full parent world inverse matrix and picks the matching bind-matrix space (world space vs mesh space), so hips stay grounded with zero drift.',
      },
      {
        q: 'How do I stop feet from sliding on the floor when retargeting between characters with different leg lengths?',
        a: 'Retarget Baker scales hip movement by the ratio of standing hip heights measured from where the animation’s feet actually touch down. If a clip still shows foot drift during planted frames, the report flags it with a "Fix with foot locking" button that activates two-bone leg IK to hold planted feet still on the ground.',
      },
    ],
  },
  'ai-game-ready-optimiser': {
    heading: 'How to automatically make any 3D model game-ready in one click',
    intro: [
      'AI Model Optimiser analyses your 3D model’s file-size breakdown (textures, geometry, animations and draw calls), explains what makes it heavy, and runs a goal-seeking optimisation loop locally in your browser until it fits your chosen platform budget.',
      'After every pass, the built-in 6-angle visual quality check compares silhouette and surface fidelity against the original and automatically rolls back any step that drops below your quality threshold — keeping rigs, skin weights, UVs and animations intact.',
    ],
    steps: [
      'Drop a GLB, glTF (+ZIP), FBX, OBJ or STL onto the 3D viewport — or load one of the built-in sample models to try it immediately.',
      'Choose a platform target (Web ≤10 MB, Mobile ≤5 MB, VR/Quest ≤8 MB, Desktop ≤50 MB, AR ≤8 MB, or Custom budgets) and toggle rig/animation preservation or LOD generation.',
      'Click Generate to run the step-by-step optimisation pipeline. Watch each pass save bytes, inspect the quality score, and lock off or undo individual steps if needed.',
      'Orbit the synced Before/After 3D comparison, verify every Pass/Over metric, and download the optimised GLB, LOD0–LOD2 ZIP pack, or HTML + JSON audit report.',
    ],
    faqs: [
      {
        q: 'Does my 3D model get uploaded to a server?',
        a: 'No. Every geometry pass, texture resize, mesh simplification, 6-angle visual check and GLB/ZIP export runs 100% locally in your browser. Only compact numerical stats JSON (never meshes or files) is sent for the optional AI explanation — and ticking "Try offline" runs everything locally with identical file output.',
      },
      {
        q: 'What happens if polygon reduction makes my model look worse?',
        a: 'Each simplification pass is rendered offscreen from 6 camera angles and scored against the original mesh. If the quality score falls below the target threshold (default 92/100) or bounding-box drift exceeds 1%, that step is automatically rolled back and retried at a gentler ratio.',
      },
      {
        q: 'Will it keep my character’s skeleton and animations?',
        a: 'Yes. With "Keep rig and animations" checked, bones, skin weights and clips are preserved while redundant keyframes are pruned cleanly.',
      },
    ],
  },
};

/** @param {string} toolId */
export function getToolGuide(toolId) {
  return TOOL_GUIDES[toolId] ?? null;
}
