/**
 * Shared AssetBench Newsroom categories, seed articles, and serializers.
 * Used by both the Cloudflare Worker API (worker/newsroom.js) and the
 * frontend Newsroom page (src/pages/news/NewsPage.js) as an instant fallback.
 */

export const NEWS_CATEGORIES = [
  {
    slug: 'releases',
    name: 'Releases',
    shortName: 'Releases',
    navGroup: 'Releases',
    description: 'New and updated games published on AssetBench.',
  },
  {
    slug: 'game-dev',
    name: 'Game Dev',
    shortName: 'Game Dev',
    navGroup: 'Game Dev',
    description: 'Engine architecture, studio production, shipping logs, physics solvers, lighting, and independent game development.',
  },
  {
    slug: 'ai-generative',
    name: 'AI & Generative Technology',
    shortName: 'AI & Generative',
    navGroup: 'AI',
    description: 'Neural rendering, procedural world generation, shader synthesis, and production-grade AI workflows.',
  },
  {
    slug: '3d-modelling',
    name: '3D Modelling & Animation',
    shortName: '3D & Animation',
    navGroup: '3D',
    description: 'Subdivision topology, USD interchange, rigging automation, motion capture, and look-dev pipelines.',
  },
  {
    slug: 'web-games',
    name: 'Web Games',
    shortName: 'Web Games',
    navGroup: 'Web Games',
    description: 'WebGPU shaders, Three.js scene optimization, WebAssembly runtimes, and zero-install browser games.',
  },
  {
    slug: 'digital-art',
    name: 'Digital Art & Design',
    shortName: 'Digital Art',
    navGroup: 'Industry',
    description: 'Art direction, material studies, typography in UI, concept illustration, and visual craft.',
  },
  {
    slug: 'assetbench-updates',
    name: 'AssetBench Updates',
    shortName: 'AssetBench',
    navGroup: 'AssetBench',
    description: 'Platform dispatches, creator tooling releases, curated asset benchmarks, and roadmap briefings from AssetBench.co.uk.',
  },
];

export const CATEGORY_MAP = Object.fromEntries(NEWS_CATEGORIES.map((c) => [c.slug, c]));

export const LEGACY_CATEGORY_SLUGS = Object.freeze({
  'game-development': 'game-dev',
  'indie-dev': 'game-dev',
  'browser-threejs': 'web-games',
  'browser-and-threejs': 'web-games',
});

export function normalizeNewsCategorySlug(rawSlug) {
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!slug) return null;
  if (CATEGORY_MAP[slug]) return slug;
  const mapped = LEGACY_CATEGORY_SLUGS[slug];
  return mapped && CATEGORY_MAP[mapped] ? mapped : null;
}

export const SEED_NEWS_ARTICLES = [
  {
    "id": "art-small-physics-engine-launch-2026",
    "slug": "small-physics-engine-browser-3d-ragdoll-collider-workbench",
    "title": "Meet Simple Physics: Browser-Local 3D Ragdolls, Colliders & Rigid-Body Stacking",
    "subtitle": "Test 6-DOF ragdoll colliders, weapon sweep collisions, cannon-es rigid-body drops, convex hull simplification, spring bones, and UCX_ collision mesh retopology right in your browser.",
    "summary": "AssetBench launches Simple Physics — a zero-install 3D physics workbench combining 7 interactive physics and collision workflows with direct Unreal UCX_, Unity, and Godot GLB export.",
    "category": "assetbench-updates",
    "tags": [
      "Simple Physics",
      "3D Physics",
      "Ragdoll",
      "Colliders",
      "UCX",
      "cannon-es"
    ],
    "author": {
      "name": "AssetBench Editorial",
      "role": "Product & Tools Desk",
      "bio": "Release notes, engineering deep dives, and creator workflows from the AssetBench Studio in London.",
      "handle": "@assetbench"
    },
    "heroImage": "/thumbnails/small-physics-engine.webp?v=4",
    "heroImageAlt": "Simple Physics running live 6-DOF ragdoll bone colliders, weapon collision sweeps, and rigid-body simulation inside AssetBench",
    "heroImageCaption": "Fig. 1 — Simple Physics workbench displaying live 6-DOF bone colliders, hitboxes, and real-time physics telemetry at assetbench.co.uk/small-physics-engine.",
    "featured": true,
    "breaking": true,
    "status": "published",
    "publishedAt": "2026-12-13T13:45:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-13T13:45:00.000Z",
    "createdAt": "2026-12-13T13:40:00.000Z",
    "readTimeMinutes": 4,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Setting up reliable physics colliders usually means bouncing back and forth between Blender, custom engine import scripts, and slow play-in-editor test loops. Today we are shipping Simple Physics on AssetBench — an interactive, 100% browser-local 3D physics workbench that lets you build, inspect, simulate, and export game-ready colliders in seconds."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Seven Live Physics Workflows in One Studio"
      },
      {
        "type": "paragraph",
        "text": "Drop any GLB or glTF character or prop into the viewport — or test immediately on the built-in rigged studio robot, ornate helm, iron-bound chest, and gothic pillar — and switch seamlessly across seven real-time modes: 6-DOF Character Ragdoll & Hitboxes, Weapon & Shield Sweep Collision Testing, cannon-es Rigid-Body Drop Stacking, Convex Hull & Compound Box Collider Simplification, Centre-of-Mass & Open-Edge Physics Diagnostics, Spring Bone Secondary Motion Baking, and Collision Mesh Retopology."
      },
      {
        "type": "callout",
        "title": "Engine-Ready UCX_ & Binary GLB Export",
        "text": "Dial in target triangle budgets, skin offsets, hull vertex caps, restitution, and friction while reading live contact normals and kinetic energy telemetry — then click Export GLB to download a clean physics-ready asset formatted for Unreal Engine (UCX_), Unity, Godot, or Three.js."
      },
      {
        "type": "paragraph",
        "text": "Like every AssetBench tool, Simple Physics runs entirely locally in your browser via Three.js and cannon-es with zero file uploads. Try it now at assetbench.co.uk/small-physics-engine."
      }
    ],
    "internalNotes": "Launch dispatch for Simple Physics."
  },
  {
    "id": "art-neural-rendering-2026",
    "slug": "neural-material-shaders-redefine-real-time-raytracing",
    "title": "How Neural Material Shaders Are Quietly Rewriting Real-Time Raytracing",
    "subtitle": "Studios are replacing multi-gigabyte PBR texture pyramids with compact learned BRDF networks that stream in kilobytes and evaluate inside a single GPU pass.",
    "summary": "A deep technical report on how real-time neural material compression is cutting VRAM footprints by over 70% while preserving anisotropic micro-surface fidelity in modern game engines.",
    "category": "ai-generative",
    "tags": [
      "Neural Rendering",
      "Raytracing",
      "Shaders",
      "VRAM",
      "PBR"
    ],
    "author": {
      "name": "Clara Hendry",
      "role": "Senior Graphics Correspondent",
      "bio": "Clara covers real-time rendering pipelines, GPU architecture, and applied machine learning for AssetBench Newsroom from London.",
      "handle": "@clarahendry"
    },
    "heroImage": "/news/images/hero-neural-rendering.webp",
    "heroImageAlt": "Real-time neural rendering workstation displaying a sculptural dark titanium and gold wireframe terrain",
    "heroImageCaption": "Fig. 1 — Neural BRDF evaluation pass running at 120fps on a calibrated studio workstation in Soho, London.",
    "featured": true,
    "breaking": true,
    "status": "published",
    "publishedAt": "2026-12-12T08:30:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-12T08:30:00.000Z",
    "createdAt": "2026-12-11T16:10:00.000Z",
    "readTimeMinutes": 7,
    "blocks": [
      {
        "type": "paragraph",
        "text": "For nearly two decades, physically based rendering has obeyed a brutally simple bargain: if you wanted weathered brass, brushed obsidian, or layered woven wool to survive a 4K close-up, you paid in gigabytes of texture memory. Production art teams routinely author six to eight 8K maps per hero asset—albedo, normal, roughness, metallic, ambient occlusion, height, and sheen—only to watch runtime streaming budgets collapse under the weight of dense urban scenes."
      },
      {
        "type": "paragraph",
        "text": "Over the past twelve months, however, a quieter architectural shift has moved out of SIGGRAPH papers and straight into commercial look-development pipelines. Instead of storing pre-baked 2D image pyramids, studios are training lightweight coordinate-based neural networks to encode the entire bidirectional reflectance distribution function (BRDF) of a surface family into less than 180 kilobytes of FP16 weights."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Inside the Sub-Millisecond Inference Pass"
      },
      {
        "type": "paragraph",
        "text": "The breakthrough is not the neural architecture itself—most production implementations rely on compact multi-layer perceptrons paired with multi-resolution hash grids—but the hardware scheduling that makes inference viable inside a 16.6ms frame budget. Modern cooperative matrix intrinsics allow pixel shaders to evaluate material weights directly inside shared L1 cache without round-tripping to global VRAM."
      },
      {
        "type": "quote",
        "text": "We stopped thinking of textures as flat photographs stretched over triangles. A neural material is a miniature optical instrument that knows how light behaves at grazing angles.",
        "attribution": "Henrik Solberg, Principal Rendering Engineer at Northgate Interactive"
      },
      {
        "type": "code",
        "language": "wgsl",
        "caption": "Simplified WGSL cooperative-matrix material lookup pass for learned micro-surface shading.",
        "code": "@compute @workgroup_size(8, 8, 1)\nfn shade_neural_surface(@builtin(global_invocation_id) gid: vec3<u32>) {\n  let uv = fetch_gbuffer_uv(gid.xy);\n  let lod = compute_anisotropic_lod(uv);\n  let latent = sample_hash_grid(uv, lod);\n  let brdf = eval_mlp_fp16(latent, view_dir(gid.xy), light_dir);\n  textureStore(hdr_output, gid.xy, vec4<f32>(brdf.radiance, 1.0));\n}"
      },
      {
        "type": "heading",
        "level": 2,
        "text": "What Changes for Asset Creators and Marketplaces"
      },
      {
        "type": "paragraph",
        "text": "For independent 3D artists and asset libraries, neural compression changes authoring workflows far less than skeptics feared. Artists continue sculpting and painting in Substance, Mari, or Blender exactly as before; the neural encoder runs as a deterministic build-time compiler step, producing a portable material package alongside standard OpenPBR fallbacks for legacy devices."
      },
      {
        "type": "callout",
        "title": "AssetBench Lab Benchmark",
        "text": "Across 42 production environment scenes tested on AssetBench reference hardware, neural texture compression reduced peak texture VRAM by 71.4% while adding only 0.42ms to the base G-buffer shading pass at 1440p."
      },
      {
        "type": "paragraph",
        "text": "With WebGPU matrix extensions already in draft standardization and console vendors aligning on unified shader weight formats, 2027 is poised to be the first release cycle where shipped games carry more kilobytes of learned optics than megabytes of DDS files."
      }
    ],
    "internalNotes": "Verified benchmark figures with AssetBench QA lab on Dec 11."
  },
  {
    "id": "art-webgpu-threejs-worlds",
    "slug": "webgpu-threejs-zero-install-worlds-hit-60fps",
    "title": "WebGPU & Three.js: Zero-Install 3D Worlds Finally Clear the 60fps Studio Bar",
    "subtitle": "Compute shaders, bindless geometry buffers, and Node Materials turn ordinary browser tabs into credible engines for architectural configurators and playable vertical slices.",
    "summary": "How the latest Three.js WebGPU renderer and WGSL compute pipelines are eliminating draw-call bottlenecks for browser-based games and real-time 3D web platforms.",
    "category": "web-games",
    "tags": [
      "Three.js",
      "WebGPU",
      "Browser Games",
      "WGSL",
      "TSL"
    ],
    "author": {
      "name": "Marcus Vance",
      "role": "Web Graphics Editor",
      "bio": "Marcus architects real-time browser graphics benchmarks and tracks WebGPU, Three.js, and WebAssembly ecosystems.",
      "handle": "@mvance_gpu"
    },
    "heroImage": "/news/images/hero-threejs-worlds.webp",
    "heroImageAlt": "Glowing amber volumetric wireframe topography projected over dark slate stone in a WebGPU graphics studio",
    "heroImageCaption": "Fig. 1 — Real-time terrain tessellation and GPU-driven frustum culling running natively inside Chromium via Three.js TSL.",
    "videoUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "isVideoFeature": true,
    "featured": true,
    "breaking": true,
    "status": "published",
    "publishedAt": "2026-12-11T15:00:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-11T15:00:00.000Z",
    "createdAt": "2026-12-10T11:20:00.000Z",
    "readTimeMinutes": 6,
    "blocks": [
      {
        "type": "paragraph",
        "text": "For years, browser-based 3D sat in an awkward middle ground: dazzling enough for interactive product launches, yet crippled by WebGL’s single-threaded state machine the moment a scene demanded dynamic shadows, dense foliage, or GPU particle physics. That ceiling has now decisively cracked."
      },
      {
        "type": "paragraph",
        "text": "With WebGPU enabled across desktop and mobile browsers—and Three.js Shading Language (TSL) maturing into a unified authoring graph—browser studios are shipping compute-driven culling, instanced crowds, and clustered deferred lighting without writing a single line of C++."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Compute Shaders Unlock True Scene Scale"
      },
      {
        "type": "paragraph",
        "text": "In WebGL 2, updating 250,000 animated blades of grass or simulating cloth meant awkward ping-pong floating-point textures or CPU bottlenecks that triggered garbage collection pauses. WebGPU compute passes operate directly on storage buffers, feeding indirect draw commands without touching JavaScript."
      },
      {
        "type": "quote",
        "text": "Our playable browser demo loads in 2.4 seconds on fiber, streams compressed KTX2 assets progressively, and holds a locked 60 frames per second on integrated laptop graphics.",
        "attribution": "Amina Patel, Co-Founder of Kestrel Playworks"
      },
      {
        "type": "paragraph",
        "text": "Equally transformative is the distribution model. Indie studios are increasingly releasing vertical slices directly on the open web before launching on Steam, turning social links into zero-friction playable trailers that convert three times better than video teasers alone."
      }
    ]
  },
  {
    "id": "art-game-engine-volumetric-lighting",
    "slug": "inside-the-new-wave-of-sparse-volumetric-lighting-engines",
    "title": "Inside the New Wave of Sparse Volumetric Lighting for Open-World Engines",
    "subtitle": "From volcanic canyons to subterranean ruins, hardware-accelerated froxel grids are delivering cinema-grade atmospheric depth without tanking frame pacing.",
    "summary": "Engine architects break down how sparse voxel fog and temporal reprojection bring dramatic atmospheric lighting to mid-tier hardware.",
    "category": "game-dev",
    "tags": [
      "Game Engines",
      "Lighting",
      "Volumetrics",
      "Rendering",
      "Architecture"
    ],
    "author": {
      "name": "Oliver Grant",
      "role": "Engine Architecture Writer",
      "bio": "Former AAA technical artist covering rendering pipelines, world streaming, and engine economics.",
      "handle": "@olivergrant_dev"
    },
    "heroImage": "/news/images/feature-game-engine.webp",
    "heroImageAlt": "Dark basalt monolith in a misty volcanic canyon illuminated by volumetric amber golden-hour light shafts",
    "heroImageCaption": "Fig. 1 — Multi-scattering atmospheric froxels tested in a bespoke open-world lighting sandbox.",
    "featured": true,
    "breaking": false,
    "status": "published",
    "publishedAt": "2026-12-10T11:45:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-10T11:45:00.000Z",
    "createdAt": "2026-12-09T14:00:00.000Z",
    "readTimeMinutes": 8,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Atmosphere is the invisible scaffolding of believable game worlds. Without physically grounded aerial perspective and light scattering, even the sharpest photogrammetry scans feel strangely miniature—like museum dioramas sealed inside a vacuum."
      },
      {
        "type": "paragraph",
        "text": "Until recently, rich volumetric light shafts forced studios to pick between blocky banding artifacts or punishing GPU fill-rate costs. A new generation of sparse froxel hierarchies allocates resolution strictly where depth discontinuities and shadow edges actually exist, slashing memory bandwidth by nearly half."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Balancing Temporal Stability With Responsive Camera Motion"
      },
      {
        "type": "paragraph",
        "text": "The hardest engineering challenge in volumetric rendering is ghosting. When a player whips the camera past a sunlit archway, aggressive temporal accumulation smears golden shafts across dark rock faces. Modern engines pair motion-vector clamping with blue-noise jitter patterns that converge cleanly within four frames."
      },
      {
        "type": "image",
        "url": "/news/images/feature-digital-art.webp",
        "alt": "Matte obsidian and brushed brass polyhedra lit by directional studio spotlights",
        "caption": "Fig. 2 — Material calibration spheres and polyhedra used to tune specular grazing response under dense fog."
      },
      {
        "type": "paragraph",
        "text": "As mid-sized teams adopt open shader modules and standardized sky-atmosphere models, atmospheric storytelling is no longer the exclusive preserve of 400-person flagship productions."
      }
    ]
  },
  {
    "id": "art-3d-sculpting-topology",
    "slug": "automated-quad-retopology-reaches-production-film-standards",
    "title": "Automated Quad Retopology Finally Meets Character Rigging Standards",
    "subtitle": "New curvature-guided remeshing solvers preserve facial edge loops and mechanical bevels, shaving days off character and hard-surface production.",
    "summary": "How next-generation topology solvers combine artist-drawn guide strokes with deformation-aware edge flow for Blender, Maya, and USD pipelines.",
    "category": "3d-modelling",
    "tags": [
      "3D Modelling",
      "Retopology",
      "Blender",
      "USD",
      "Character Art"
    ],
    "author": {
      "name": "Sora Takahashi",
      "role": "3D Pipeline Specialist",
      "bio": "Sora writes about digital sculpting, OpenUSD workflows, and character rigging across games and animation."
    },
    "heroImage": "/news/images/feature-3d-sculpting.webp",
    "heroImageAlt": "Precision stylus beside a dark pen display showing a sculpted brushed-bronze mechanical topology mesh",
    "heroImageCaption": "Fig. 1 — Hard-surface mechanical mask automatically retopologized with preserved crease loops and quad symmetry.",
    "featured": false,
    "breaking": true,
    "status": "published",
    "publishedAt": "2026-12-09T09:15:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-09T09:15:00.000Z",
    "createdAt": "2026-12-08T18:00:00.000Z",
    "readTimeMinutes": 5,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Every character artist knows the quiet dread that follows an exhilarating sculpting session: ten hours of manual quad-by-quad retopology just to turn a ten-million-polygon clay study into a mesh that bends cleanly at the elbow and eyelid."
      },
      {
        "type": "paragraph",
        "text": "Recent breakthroughs in field-aligned quad meshing—augmented by semantic landmark detection—are turning that chore into a ten-minute supervised pass. By anchoring continuous edge rings around eyes, lips, and mechanical hinges before solving interior density, artists retain complete anatomical control."
      },
      {
        "type": "quote",
        "text": "Automation should never replace artistic intent. Good tools remove repetitive vertex pushing so sculptors can spend their energy on silhouette and silhouette readability.",
        "attribution": "Nadia Al-Mansoor, Lead Character Artist"
      },
      {
        "type": "paragraph",
        "text": "With OpenUSD increasingly serving as the connective tissue between sculpting tools and game engines, clean quad topology with embedded crease weights is becoming a universal first-class exchange format."
      }
    ]
  },
  {
    "id": "art-indie-london-studios",
    "slug": "why-five-person-indie-studios-are-outshipping-mid-tier-publishers",
    "title": "Why Five-Person Indie Studios Are Quietly Outshipping Mid-Tier Publishers",
    "subtitle": "Lean asset pipelines, shared shader libraries, and disciplined scope are powering a renaissance of deeply authored independent games across the UK and Europe.",
    "summary": "An inside portrait of small London and Bristol game teams building visually distinctive worlds in under 18 months through modular tooling.",
    "category": "game-dev",
    "tags": [
      "Indie Dev",
      "UK Games",
      "Studio Economics",
      "Production",
      "Shipping"
    ],
    "author": {
      "name": "Eleanor Brooks",
      "role": "Industry & Culture Editor",
      "bio": "Eleanor reports on independent studios, creative funding models, and the business of interactive art."
    },
    "heroImage": "/news/images/feature-indie-studio.webp",
    "heroImageAlt": "Independent game studio desk in London at twilight with dual monitors, architectural sketches, and warm lamp light",
    "heroImageCaption": "Fig. 1 — Late-evening level greyboxing session at an independent four-person studio overlooking the Thames.",
    "featured": false,
    "breaking": false,
    "status": "published",
    "publishedAt": "2026-12-08T14:20:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-08T14:20:00.000Z",
    "createdAt": "2026-12-07T10:00:00.000Z",
    "readTimeMinutes": 6,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Walk into a four-person studio in Clerkenwell or Bristol today and you will notice an unmistakable calm. There are no sprawling multi-continent outsourcing spreadsheets, no five-year engine rewrites, and no 90-page design bibles rewritten every quarter."
      },
      {
        "type": "paragraph",
        "text": "Instead, a new wave of independent developers is pairing high-craft modular asset foundations with razor-sharp artistic constraints. By building reusable kits for architectural trim, lighting presets, and audio stems, five specialists can achieve the visual coherence that used to require forty."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Curated Libraries Over Reinventing Every Bolt"
      },
      {
        "type": "paragraph",
        "text": "Smart indie directors treat art budgets like film cinematography: pour custom craftsmanship into the hero silhouettes, lighting mood, and tactile UI that players remember, while leaning on rigorously benchmarked, consistent base assets for structural dressing."
      },
      {
        "type": "callout",
        "title": "UK Indie Production Snapshot",
        "text": "In AssetBench’s Q4 creator survey of 310 independent studios, teams under 8 developers reported cutting greybox-to-vertical-slice schedules by 38% year-on-year."
      }
    ]
  },
  {
    "id": "art-digital-art-obsidian-brass",
    "slug": "tactile-minimalism-return-of-architectural-materials-in-game-ui",
    "title": "Tactile Minimalism: The Return of Stone, Brass, and Editorial Typography in Game UI",
    "subtitle": "Design directors are trading glossy neon HUD clutter for museum-grade material restraint, serif legibility, and negative space.",
    "summary": "How industrial design and print magazine traditions are shaping a calmer, more legible aesthetic across sci-fi and strategy interfaces.",
    "category": "digital-art",
    "tags": [
      "Art Direction",
      "UI Design",
      "Typography",
      "Materials",
      "Aesthetics"
    ],
    "author": {
      "name": "Julian Mercer",
      "role": "Design & Visual Culture Critic",
      "bio": "Julian examines art direction, typography, and industrial design influences across interactive media."
    },
    "heroImage": "/news/images/feature-digital-art.webp",
    "heroImageAlt": "Sculpted matte black obsidian and brushed brass polyhedra on a dark travertine pedestal",
    "heroImageCaption": "Fig. 1 — Real-world stone and patinated metal studies informing modern diegetic interface palettes.",
    "featured": false,
    "breaking": false,
    "status": "published",
    "publishedAt": "2026-12-07T12:00:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-07T12:00:00.000Z",
    "createdAt": "2026-12-06T09:00:00.000Z",
    "readTimeMinutes": 5,
    "blocks": [
      {
        "type": "paragraph",
        "text": "For over a decade, futuristic game interfaces defaulted to the same visual shorthand: electric cyan glow, floating holographic hex grids, and microscopic uppercase telemetry competing for every pixel of peripheral vision."
      },
      {
        "type": "paragraph",
        "text": "A sharp counter-movement is now visible across prestige indies and major studio releases alike. Drawing inspiration from Swiss editorial layouts, modernist architecture, and high-precision optical instruments, art directors are crafting dark-mode interfaces built on matte charcoal surfaces, hairline rules, warm brass accents, and generously leaded typography."
      },
      {
        "type": "quote",
        "text": "When you strip away neon bloom and unnecessary chrome, every deliberate highlight suddenly carries emotional weight.",
        "attribution": "Freya Lindqvist, UI Art Director"
      },
      {
        "type": "paragraph",
        "text": "Beyond pure aesthetics, tactile restraint directly improves accessibility. Higher contrast ratios, calm motion curves, and clear typographic hierarchy allow players to read complex systems effortlessly across both 4K monitors and handheld screens."
      }
    ]
  },
  {
    "id": "art-assetbench-newsroom-api-launch",
    "slug": "introducing-assetbench-newsroom-and-open-news-distribution-api",
    "title": "Introducing AssetBench Newsroom & Public News API v1",
    "subtitle": "Workbench Labs launches AssetBench Newsroom alongside a public JSON API and RSS 2.0 feed covering browser-based 3D pipelines, real-time shaders, and platform releases.",
    "summary": "AssetBench.co.uk opens its dedicated editorial desk with live developer syndication for studios, technical artists, and indie game creators.",
    "category": "assetbench-updates",
    "tags": [
      "AssetBench",
      "Workbench Labs",
      "Public API",
      "RSS",
      "Newsroom"
    ],
    "author": {
      "name": "Workbench Labs",
      "role": "AssetBench.co.uk",
      "bio": "Official tool releases, browser 3D benchmarks, and platform briefings from Workbench Labs in the UK."
    },
    "heroImage": "/news/images/hero-threejs-worlds.webp",
    "heroImageAlt": "AssetBench 3D workbench display projecting golden volumetric mesh topology",
    "heroImageCaption": "Fig. 1 — AssetBench Newsroom brings technical journalism and live API feeds directly into the AssetBench workbench.",
    "featured": false,
    "breaking": true,
    "status": "published",
    "publishedAt": "2026-12-12T07:00:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-12T07:00:00.000Z",
    "createdAt": "2026-12-11T09:00:00.000Z",
    "readTimeMinutes": 4,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Today Workbench Labs is launching AssetBench Newsroom directly inside AssetBench.co.uk—a focused technical publication covering local-first 3D pipelines, WebGPU graphics, indie game production, and new releases across our browser utility suite."
      },
      {
        "type": "paragraph",
        "text": "From GLB optimization and RetopoLab mesh workflows to Asset Report library audits and VectorForge vectorization, every dispatch is written for developers who ship real-time assets daily."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Built for Open Syndication From Day One"
      },
      {
        "type": "paragraph",
        "text": "Alongside the Newsroom reader experience, we are releasing the public AssetBench News API (v1) and a standards-compliant RSS 2.0 feed. External studios, engine plugins, and developer sites can pull published headlines, cover imagery, editorial summaries, and canonical links without authentication."
      },
      {
        "type": "callout",
        "title": "Attribution & Editorial Rights",
        "text": "Our public API and RSS feed distribute headlines, imagery, summaries, and canonical links for discovery and attribution. Complete full-text republication remains reserved to AssetBench.co.uk unless explicitly licensed."
      }
    ]
  },
  {
    "id": "art-assetbench-retopolab-glb-update",
    "slug": "retopolab-and-glb-optimizer-local-browser-pipeline-benchmarks",
    "title": "Inside RetopoLab & GLB Optimizer: Local-First 3D Compression Without Cloud Uploads",
    "subtitle": "How Workbench Labs processes polygon reduction, ORM texture packing, LOD generation, and quad retopology entirely inside the browser.",
    "summary": "A closer look at how AssetBench keeps proprietary studio GLB, FBX, and OBJ models 100% on your device while delivering Quest, mobile, and WebGPU readiness.",
    "category": "assetbench-updates",
    "tags": [
      "AssetBench",
      "GLB Optimizer",
      "RetopoLab",
      "Asset Report",
      "KTX2"
    ],
    "author": {
      "name": "Workbench Labs",
      "role": "AssetBench.co.uk",
      "bio": "Official tool releases, browser 3D benchmarks, and platform briefings from Workbench Labs in the UK."
    },
    "heroImage": "/news/images/feature-3d-sculpting.webp",
    "heroImageAlt": "RetopoLab precision quad topology mesh inspected on a dark studio pen display",
    "heroImageCaption": "Fig. 1 — Client-side quad retopology and LOD preview running locally in the browser with zero server file uploads.",
    "featured": false,
    "breaking": true,
    "status": "published",
    "publishedAt": "2026-12-10T09:30:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-10T09:30:00.000Z",
    "createdAt": "2026-12-09T11:00:00.000Z",
    "readTimeMinutes": 5,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Game studios and freelance 3D artists are rightly cautious about uploading unreleased characters, architectural props, and licensed textures to remote processing servers. That is why every utility on AssetBench.co.uk—from GLB Optimizer and RetopoLab to Texture Rewrapper and Asset Report—runs locally in your browser."
      },
      {
        "type": "heading",
        "level": 2,
        "text": "Auditing Entire Libraries With Asset Report"
      },
      {
        "type": "paragraph",
        "text": "Before shipping a build to mobile phones, standalone VR headsets, or web viewports, teams can drop entire folders of GLB and glTF files into Asset Report to inspect polygon budgets, texture memory footprints, draw-call counts, and platform readiness verdicts in seconds."
      },
      {
        "type": "callout",
        "title": "Local-First Processing Guarantee",
        "text": "Models, textures, and vector exports processed in AssetBench tools never leave your local machine—combining desktop-class privacy with instant zero-install browser access."
      }
    ]
  },
  {
    "id": "art-assetbench-verified-gltf-spec",
    "slug": "assetbench-publishes-2027-gltf-and-ktx2-performance-standard",
    "title": "AssetBench Publishes Its 2027 glTF & KTX2 Web Performance Standard",
    "subtitle": "New automated inspection checks inside Asset Report verify draw-call budgets, mipmap chains, ORM packing, and Draco/Meshopt compression.",
    "summary": "How AssetBench’s browser validation benchmark helps creators ship glTF and KTX2 assets with predictable frame times across mobile, Quest, and desktop GPUs.",
    "category": "assetbench-updates",
    "tags": [
      "AssetBench",
      "glTF",
      "KTX2",
      "Asset Report",
      "Optimization"
    ],
    "author": {
      "name": "Workbench Labs",
      "role": "AssetBench.co.uk",
      "bio": "Official tool releases, browser 3D benchmarks, and platform briefings from Workbench Labs in the UK."
    },
    "heroImage": "/news/images/feature-game-engine.webp",
    "heroImageAlt": "Real-time architectural scene benchmarked under AssetBench glTF and KTX2 validation",
    "featured": false,
    "breaking": false,
    "status": "published",
    "publishedAt": "2026-12-04T09:00:00.000Z",
    "scheduledAt": null,
    "updatedAt": "2026-12-04T09:00:00.000Z",
    "createdAt": "2026-12-03T11:00:00.000Z",
    "readTimeMinutes": 4,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Asset performance should never be a guessing game discovered two weeks before launch. Today Workbench Labs is publishing our open 2027 validation specification for glTF 2.0 and KTX2-compressed real-time assets."
      },
      {
        "type": "paragraph",
        "text": "Every audited package inside AssetBench reports triangle density per LOD tier, GPU texture VRAM footprint, ORM channel efficiency, and first-frame decode latency across desktop, mobile, and VR hardware."
      }
    ]
  },
  {
    "id": "art-draft-upcoming-shader-report",
    "slug": "q1-2027-gpu-shader-compiler-benchmark-draft",
    "title": "[Draft] Q1 2027 Cross-Engine Shader Compiler Latency Report",
    "subtitle": "Internal working draft comparing pipeline state object (PSO) warm-up times across Vulkan, DX12, Metal, and WebGPU.",
    "summary": "Unpublished editorial draft reserved strictly for the private AssetBench Publishing Dashboard.",
    "category": "game-dev",
    "tags": [
      "Shaders",
      "Benchmarks",
      "Internal Draft"
    ],
    "author": {
      "name": "Oliver Grant",
      "role": "Engine Architecture Writer",
      "bio": "Former AAA technical artist covering rendering pipelines, world streaming, and engine economics."
    },
    "heroImage": "/news/images/hero-neural-rendering.webp",
    "heroImageAlt": "Shader compiler benchmark workstation",
    "featured": false,
    "breaking": false,
    "status": "draft",
    "publishedAt": null,
    "scheduledAt": null,
    "updatedAt": "2026-12-12T06:00:00.000Z",
    "createdAt": "2026-12-12T05:30:00.000Z",
    "readTimeMinutes": 5,
    "blocks": [
      {
        "type": "paragraph",
        "text": "Working notes: Waiting on final Metal 4 PSO cache measurements before editorial sign-off. This draft must never appear on public API endpoints, RSS feeds, or sitemaps."
      }
    ],
    "internalNotes": "Embargoed until January benchmark verification is complete."
  }
];

export function isArticlePublished(article, nowMs = Date.now()) {
  if (!article) return false;
  if (article.status === 'published') return true;
  if (article.status === 'scheduled' && article.scheduledAt) {
    return Date.parse(article.scheduledAt) <= nowMs;
  }
  return false;
}

export function sortArticlesDesc(list) {
  return [...list].sort((a, b) => {
    const da = Date.parse(a.publishedAt || a.updatedAt || a.createdAt || 0) || 0;
    const db = Date.parse(b.publishedAt || b.updatedAt || b.createdAt || 0) || 0;
    return db - da;
  });
}

export function toPublicSummary(article, origin = 'https://www.assetbench.co.uk') {
  const base = String(origin || 'https://www.assetbench.co.uk').replace(/\/+$/, '');
  const canonicalSlug = normalizeNewsCategorySlug(article.category);
  const cat = (canonicalSlug && CATEGORY_MAP[canonicalSlug]) || CATEGORY_MAP['game-dev'] || NEWS_CATEGORIES[0];
  const imgUrl = article.heroImage || '/news/images/hero-neural-rendering.webp';
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    subtitle: article.subtitle || '',
    summary: article.summary || '',
    category: {
      slug: cat.slug,
      name: cat.name,
      shortName: cat.shortName,
    },
    tags: Array.isArray(article.tags) ? article.tags : [],
    author: {
      name: article.author?.name || 'Workbench Labs',
      role: article.author?.role || 'AssetBench Newsroom',
    },
    image: {
      url: imgUrl,
      alt: article.heroImageAlt || article.title,
      caption: article.heroImageCaption || '',
    },
    videoUrl: article.videoUrl || '',
    isVideoFeature: Boolean(article.isVideoFeature || article.videoUrl),
    sourceUrl: article.sourceUrl || '',
    verbatim: Boolean(article.verbatim),
    featured: Boolean(article.featured),
    breaking: Boolean(article.breaking),
    publishedAt: article.publishedAt || article.updatedAt || new Date().toISOString(),
    updatedAt: article.updatedAt || article.publishedAt || new Date().toISOString(),
    readTimeMinutes: Number(article.readTimeMinutes) || 4,
    articleUrl: `${base}/news/${article.slug}`,
    canonicalUrl: `${base}/news/${article.slug}`,
    attribution: {
      publisher: 'AssetBench Newsroom',
      siteUrl: base,
      notice: 'Headlines, summaries and links may be syndicated with attribution to AssetBench.co.uk.',
      republicationAllowed: false,
      termsUrl: `${base}/terms`,
    },
  };
}

export function toEditorialFull(article, allPublished, origin = 'https://www.assetbench.co.uk') {
  const summary = toPublicSummary(article, origin);
  const related = sortArticlesDesc(allPublished)
    .filter((a) => a.id !== article.id)
    .sort((a, b) => Number(b.category === article.category) - Number(a.category === article.category))
    .slice(0, 3)
    .map((a) => toPublicSummary(a, origin));

  return {
    ...summary,
    authorFull: {
      name: article.author?.name || 'Workbench Labs',
      role: article.author?.role || 'AssetBench Newsroom',
      bio: article.author?.bio || 'Editorial reporting and pipeline benchmarks from AssetBench.co.uk.',
      handle: article.author?.handle || '',
    },
    blocks: Array.isArray(article.blocks) ? article.blocks : [],
    relatedArticles: related,
  };
}
