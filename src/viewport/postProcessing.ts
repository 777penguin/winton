import * as THREE from "three";
import { RenderPipeline, WebGPURenderer } from "three/webgpu";
import {
  clamp,
  dot,
  exp2,
  float,
  fract,
  length,
  max,
  mix,
  pass,
  screenUV,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import { chromaticAberration } from "three/examples/jsm/tsl/display/ChromaticAberrationNode.js";
import { dof } from "three/examples/jsm/tsl/display/DepthOfFieldNode.js";
import { gaussianBlur } from "three/examples/jsm/tsl/display/GaussianBlurNode.js";
import { sharpen } from "three/examples/jsm/tsl/display/SharpenNode.js";
import type Node from "three/src/nodes/core/Node.js";
import { POST_LOOK_PRESETS } from "../stores/usePostFxStore";
import type { PostProcessingSettings } from "../types";

export interface PostProcessingController {
  isActive: (settings: PostProcessingSettings) => boolean;
  render: (
    camera: THREE.Camera,
    settings: PostProcessingSettings,
    autoFocusDist: number,
    timeSec: number
  ) => void;
  dispose: () => void;
}

function hasActiveGradeOrLook(s: PostProcessingSettings): boolean {
  return (
    s.lookPreset !== "neutral" ||
    s.vignetteEnabled ||
    s.grainEnabled ||
    Math.abs(s.exposureOffset) > 0.001 ||
    Math.abs(s.contrast) > 0.001 ||
    Math.abs(s.saturation) > 0.001 ||
    Math.abs(s.temperature) > 0.001
  );
}

function isPostFxActive(s: PostProcessingSettings): boolean {
  if (!s.enabled) return false;
  return (
    s.bloomEnabled ||
    s.dofEnabled ||
    s.blurEnabled ||
    s.chromaticEnabled ||
    s.sharpenEnabled ||
    hasActiveGradeOrLook(s)
  );
}

function topologySignature(s: PostProcessingSettings): string {
  return [
    s.dofEnabled ? "dof" : "",
    s.blurEnabled ? "blur" : "",
    s.bloomEnabled ? "bloom" : "",
    s.chromaticEnabled ? "ca" : "",
    s.sharpenEnabled ? "sharp" : "",
  ].join("|");
}

/** Creates a lazy, topology-cached Three.js WebGPU RenderPipeline post-processor. */
export function createPostProcessingController(
  renderer: WebGPURenderer,
  scene: THREE.Scene,
  initialCamera: THREE.Camera
): PostProcessingController {
  let pipeline: RenderPipeline | null = null;
  let scenePass: ReturnType<typeof pass> | null = null;
  let currentTopology = "";
  let disposed = false;

  const uBloomStrength = uniform(0.28);
  const uBloomRadius = uniform(0.42);
  const uBloomThreshold = uniform(0.95);

  const uDofFocus = uniform(2.2);
  const uDofFocalRange = uniform(1.4);
  const uDofBokeh = uniform(2.4);

  const uBlurStrength = uniform(0.65);
  const uChromaticStrength = uniform(0.35);
  const uSharpenValue = uniform(1.35);

  const uExposure = uniform(0.0);
  const uContrast = uniform(0.0);
  const uSaturation = uniform(0.0);
  const uTemperature = uniform(0.0);
  const uVignette = uniform(0.0);
  const uGrain = uniform(0.0);
  const uTint = uniform(new THREE.Vector3(1, 1, 1));
  const uMonochrome = uniform(0.0);
  const uTime = uniform(0.0);

  const buildOutputGraph = (settings: PostProcessingSettings): Node<"vec4"> => {
    if (!scenePass) {
      scenePass = pass(scene, initialCamera);
    }

    let node: Node<"vec4"> = scenePass.getTextureNode("output");

    if (settings.dofEnabled) {
      node = dof(
        node,
        scenePass.getViewZNode(),
        uDofFocus,
        uDofFocalRange,
        uDofBokeh
      ) as unknown as Node<"vec4">;
    }

    if (settings.blurEnabled) {
      node = gaussianBlur(node, vec2(uBlurStrength), 3, {
        premultipliedAlpha: true,
      });
    }

    if (settings.bloomEnabled) {
      const bloomNode = bloom(
        node,
        uBloomStrength,
        uBloomRadius,
        uBloomThreshold
      );
      node = vec4(node.rgb.add(bloomNode.rgb), node.a);
    }

    if (settings.chromaticEnabled) {
      node = chromaticAberration(node, uChromaticStrength, vec2(0.5, 0.5), float(1.1)) as unknown as Node<"vec4">;
    }

    if (settings.sharpenEnabled) {
      node = sharpen(node, uSharpenValue, false);
    }

    // Inline linear HDR color grade, temperature shift, look preset tint, vignette, and film grain
    const warmTint = vec3(
      float(1.0).add(uTemperature.mul(0.14)),
      float(1.0).add(uTemperature.mul(0.03)),
      float(1.0).sub(uTemperature.mul(0.14))
    );
    let col = node.rgb.mul(exp2(uExposure)).mul(uTint).mul(warmTint);
    col = col.sub(0.5).mul(float(1.0).add(uContrast)).add(0.5);
    col = max(col, vec3(0.0));

    const luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    const mono = vec3(luma);
    col = mix(mono, col, max(float(0.0), float(1.0).add(uSaturation)));
    col = mix(col, mono, clamp(uMonochrome, 0.0, 1.0));

    const centered = screenUV.sub(0.5).mul(vec2(1.18, 1.0));
    const vig = smoothstep(0.25, 0.92, length(centered));
    col = col.mul(float(1.0).sub(vig.mul(uVignette)));

    const noise = fract(
      sin(dot(screenUV.mul(512.0).add(uTime.mul(0.037)), vec2(12.9898, 78.233))).mul(43758.5453)
    ).sub(0.5);
    col = max(col.add(noise.mul(uGrain)), vec3(0.0));

    return vec4(col, node.a);
  };

  const syncUniforms = (
    s: PostProcessingSettings,
    autoFocusDist: number,
    timeSec: number
  ) => {
    const preset = POST_LOOK_PRESETS[s.lookPreset] ?? POST_LOOK_PRESETS.neutral;

    uBloomStrength.value = s.bloomStrength;
    uBloomRadius.value = s.bloomRadius;
    uBloomThreshold.value = s.bloomThreshold;

    uDofFocus.value = Math.max(0.15, s.dofAutoFocus ? autoFocusDist : s.dofFocusDistance);
    uDofFocalRange.value = Math.max(0.05, s.dofFocalRange);
    uDofBokeh.value = Math.max(0.1, s.dofBokehScale);

    uBlurStrength.value = Math.max(0.01, s.blurStrength);
    uChromaticStrength.value = s.chromaticStrength;
    uSharpenValue.value = Math.max(0.05, 2.0 - Math.max(0, Math.min(1, s.sharpenStrength)) * 1.85);

    uExposure.value = preset.exposureOffset + s.exposureOffset;
    uContrast.value = preset.contrast + s.contrast;
    uSaturation.value = preset.saturation + s.saturation;
    uTemperature.value = s.temperature;
    uVignette.value = s.vignetteEnabled
      ? Math.max(0, Math.min(0.95, preset.vignette + s.vignetteStrength))
      : preset.vignette;
    uGrain.value = s.grainEnabled
      ? Math.max(0, Math.min(0.2, preset.grain + s.grainStrength))
      : preset.grain;
    uTint.value.set(preset.tint[0], preset.tint[1], preset.tint[2]);
    uMonochrome.value = preset.monochrome;
    uTime.value = timeSec % 1000;
  };

  return {
    isActive: isPostFxActive,
    render(camera, settings, autoFocusDist, timeSec) {
      if (disposed) return;
      if (!isPostFxActive(settings)) {
        renderer.render(scene, camera);
        return;
      }

      syncUniforms(settings, autoFocusDist, timeSec);
      const nextTopo = topologySignature(settings);

      if (!pipeline || !scenePass) {
        scenePass = pass(scene, camera);
        currentTopology = nextTopo;
        pipeline = new RenderPipeline(renderer, buildOutputGraph(settings));
      } else {
        scenePass.camera = camera;
        if (nextTopo !== currentTopology) {
          currentTopology = nextTopo;
          pipeline.outputNode = buildOutputGraph(settings);
          pipeline.needsUpdate = true;
        }
      }

      pipeline.render();
    },
    dispose() {
      disposed = true;
      pipeline?.dispose();
      pipeline = null;
      scenePass = null;
      currentTopology = "";
    },
  };
}
