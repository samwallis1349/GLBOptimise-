/**
 * The hero's camera back: one multisampled HDR scene pass, a short blur chain used for both bloom and depth of field,
 * and a final composite (filmic tone map, dither). Output is premultiplied, so page content can sit behind the robot.
 */
import * as THREE from 'three';

/**
 * The scene pass stores sqrt(c / (1 + max(c))): multisampling then averages edges in display-like values (no jagged
 * highlights), and eight bits a channel are enough, which is what keeps the hero's memory low.
 * Materials in heroScene.js pack with PACK; every reader of that target unpacks with expand().
 */
export const PACK = 'gl_FragColor.rgb /= 1.0 + max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)); gl_FragColor.rgb = sqrt(max(gl_FragColor.rgb, 0.0));';
const EXPAND = 'vec3 expand(vec3 c){ c *= c; return c / (1.0 - min(max(c.r, max(c.g, c.b)), 0.955)); }';
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createPost(renderer, { samples = 4, levels = 5, focus = true } = {}) {
  const target = (extra = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra });
  const scene = target({ depthBuffer: true, samples, type: THREE.UnsignedByteType });
  if (focus) { // only depth of field reads depth back
    scene.depthTexture = new THREE.DepthTexture(4, 4);
    scene.depthTexture.type = THREE.UnsignedIntType;
  }
  const down = Array.from({ length: levels }, () => target());
  const up = Array.from({ length: levels - 1 }, () => target());

  const make = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
  const downMat = make({ map: { value: null }, px: { value: new THREE.Vector2() }, packed: { value: 0 } }, `
    ${EXPAND} varying vec2 vUv; uniform sampler2D map; uniform vec2 px;
    uniform float packed;
    vec4 s(vec2 o){ vec4 c = texture2D(map, vUv + o * px); if (packed > 0.5) c.rgb = expand(c.rgb); return c; }
    void main(){ gl_FragColor = s(vec2(0.0)) * 0.25 + (s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.1875; }`);
  const upMat = make({ map: { value: null }, base: { value: null }, px: { value: new THREE.Vector2() }, spread: { value: 0.6 } }, `
    varying vec2 vUv; uniform sampler2D map; uniform sampler2D base; uniform vec2 px; uniform float spread;
    vec4 s(vec2 o){ return texture2D(map, vUv + o * px); }
    void main(){
      vec4 blur = s(vec2(0.0)) * 0.25 + (s(vec2(-1.0,0.0)) + s(vec2(1.0,0.0)) + s(vec2(0.0,-1.0)) + s(vec2(0.0,1.0))) * 0.125
        + (s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.0625;
      gl_FragColor = mix(texture2D(base, vUv), blur, spread);
    }`);
  const finalMat = make({
    map: { value: scene.texture }, bloom: { value: up[0].texture }, soft: { value: down[0].texture }, softer: { value: down[1].texture }, depth: { value: scene.depthTexture },
    toneMappingExposure: { value: 1 }, bloomPower: { value: 0.1 }, backlight: { value: 1 }, pool: { value: new THREE.Vector2(0.5, 0.54) }, aspect: { value: 1 }, texel: { value: new THREE.Vector2() }, focus: { value: 4 }, aperture: { value: 0 }, near: { value: 0.1 }, far: { value: 40 }, time: { value: 0 }, edge: { value: 0 }, wall: { value: new THREE.Vector3(0.092, 0.068, 0.038) },
  }, `
    varying vec2 vUv;
    ${EXPAND}
    uniform float backlight, aspect; uniform vec3 wall; uniform vec2 pool; uniform vec2 texel;
    #include <tonemapping_pars_fragment>
    uniform sampler2D map, bloom, soft, softer, depth;
    uniform float edge, bloomPower, focus, aperture, near, far, time;
    float viewZ(vec2 uv){ float z = texture2D(depth, uv).x; return near * far / (far - z * (far - near)); }
    void main(){
      vec4 c = texture2D(map, vUv);
      c.rgb = expand(c.rgb);
      if (aperture > 0.001) {
        // the nearest thing around this pixel decides the blur, so soft parts keep soft outlines against the empty studio
        float z = viewZ(vUv);
        for (int i = 0; i < 8; i++) { float a = float(i) * 0.785398; z = min(z, viewZ(vUv + vec2(cos(a), sin(a)) * texel * (i % 2 == 0 ? 7.0 : 3.5))); }
        float coc = clamp(abs(z - focus) / z * aperture, 0.0, 1.0);
        c = mix(c, mix(texture2D(soft, vUv), texture2D(softer, vUv), smoothstep(0.35, 1.0, coc)), smoothstep(0.04, 0.4, coc));
      }
      vec3 glow = texture2D(bloom, vUv).rgb * bloomPower;
      vec3 rgb = ACESFilmicToneMapping(c.rgb + glow);
      rgb = pow(rgb, vec3(1.0 / 2.2));
      // a pool of light in the theme's colour on the studio wall, drawn here so the dither below keeps it free of banding
      vec2 d = (vUv - pool) * vec2(max(aspect, 0.62), 1.0);
      float lit = exp(-dot(d, d) * 5.2) * backlight;
      rgb += wall * lit * (1.0 - clamp(c.a, 0.0, 1.0));
      float n = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      rgb = max(vec3(0.0), rgb + (n - 0.5) * 0.013 * smoothstep(0.0, 0.03, max(rgb.r, max(rgb.g, rgb.b))));
      float light = max(rgb.r, max(rgb.g, rgb.b));
      gl_FragColor = vec4(rgb, max(clamp(c.a, 0.0, 1.0), light));
      // the frame melts into the page at its sides
      if (edge > 0.0) gl_FragColor *= smoothstep(0.0, edge, min(vUv.x, 1.0 - vUv.x));
    }`);

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finalMat);
  quad.frustumCulled = false;
  const stage = new THREE.Scene().add(quad);
  const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(stage, lens); };

  return {
    uniforms: finalMat.uniforms,
    setSize(w, h) {
      scene.setSize(w, h);
      finalMat.uniforms.aspect.value = w / h;
      finalMat.uniforms.texel.value.set(1 / w, 1 / h);
      down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
      up.forEach((t, i) => t.setSize(down[i].width, down[i].height));
    },
    render(world, camera) {
      finalMat.uniforms.near.value = camera.near;
      finalMat.uniforms.far.value = camera.far;
      renderer.setRenderTarget(scene);
      renderer.render(world, camera);
      let from = scene;
      for (const t of down) { downMat.uniforms.map.value = from.texture; downMat.uniforms.packed.value = from === scene ? 1 : 0; downMat.uniforms.px.value.set(1 / from.width, 1 / from.height); pass(downMat, t); from = t; }
      for (let i = up.length - 1; i >= 0; i -= 1) {
        upMat.uniforms.map.value = from.texture; upMat.uniforms.base.value = down[i].texture; upMat.uniforms.px.value.set(1 / from.width, 1 / from.height);
        pass(upMat, up[i]); from = up[i];
      }
      pass(finalMat, null);
    },
    dispose() {
      scene.depthTexture?.dispose();
      [scene, ...down, ...up].forEach((t) => t.dispose());
      [downMat, upMat, finalMat].forEach((m) => m.dispose());
      quad.geometry.dispose();
    },
  };
}
