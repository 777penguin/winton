import { useEffect, useRef } from "react";
import * as THREE from "three";
import { MeshBasicNodeMaterial, WebGPURenderer } from "three/webgpu";
import {
  abs,
  clamp,
  float,
  fract,
  length,
  mix,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import { resolveThemeColors } from "../theme/themes";
import { useWintonStore } from "../stores/useWintonStore";

const BOKEH_ORB_COUNT = 14;

function hash21(x: number, y: number): number {
  const px = ((x * 123.34) % 1 + 1) % 1;
  const py = ((y * 456.21) % 1 + 1) % 1;
  const dotVal = px * (px + 45.32) + py * (py + 45.32);
  const raw = (px + dotVal) * (py + dotVal);
  return ((raw % 1) + 1) % 1;
}

const BOKEH_ORBS = Array.from({ length: BOKEH_ORB_COUNT }, (_, i) => {
  const depth = 0.35 + (((i * 0.37) % 1 + 1) % 1) * 0.65;
  const seedX = hash21(i, 1.7);
  const seedY = hash21(i, 9.3);
  const radius = mixNum(0.11, 0.36, 1.0 - depth);
  const edge = mixNum(0.04, 0.14, 1.0 - depth);
  return { index: i, depth, seedX, seedY, radius, edge };
});

function mixNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Live WebGPU (with automatic WebGL2 fallback) Bokeh Drift animated background.
 * Renders multi-depth camera aperture bokeh orbs over deep obsidian glass with
 * theme-reactive accents, mouse parallax, and frosted blur.
 */
export function FresnelGlassBg() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const themeId = useWintonStore((s) => s.config.themeId);
  const customAccent = useWintonStore((s) => s.config.customAccent);
  const animatedBackground = useWintonStore((s) => s.config.video.animatedBackground);
  const setRendererBackend = useWintonStore((s) => s.setRendererBackend);

  const accentUniformRef = useRef(uniform(new THREE.Color("#e4e4e7")));
  const secondaryUniformRef = useRef(uniform(new THREE.Color("#94a3b8")));

  useEffect(() => {
    const { accent, secondary } = resolveThemeColors(themeId, customAccent);
    accentUniformRef.current.value.set(accent);
    secondaryUniformRef.current.value.set(secondary);
  }, [themeId, customAccent]);

  useEffect(() => {
    if (!animatedBackground) return;
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;
    let renderer: WebGPURenderer | null = null;
    const targetPointer = new THREE.Vector2(0, 0);
    const smoothPointer = new THREE.Vector2(0, 0);

    const onPointerMove = (e: PointerEvent) => {
      targetPointer.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      targetPointer.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    };
    const onPointerLeave = () => {
      targetPointer.set(0, 0);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#05060b");

    const initAspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.set(0, 0, 1);

    const uAccent = accentUniformRef.current;
    const uSecondary = secondaryUniformRef.current;
    const uAspect = uniform(initAspect);
    const uMouse = uniform(new THREE.Vector2(0, 0));
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const speedScale = reducedMotion ? 0.25 : 1.0;

    const planeGeo = new THREE.PlaneGeometry(2, 2);
    const mat = new MeshBasicNodeMaterial();

    const screenUv = uv();
    const p = screenUv.sub(0.5).mul(vec2(uAspect.mul(2.0), float(2.0)));
    const t = time.mul(speedScale);

    const bgGlowCenter = vec2(float(0.5).add(uMouse.x.mul(0.06)), float(0.48));
    const bgGlow = pow(
      clamp(float(1.0).sub(length(screenUv.sub(bgGlowCenter)).mul(1.15)), 0.0, 1.0),
      2.0
    ).mul(0.045);

    let col: Node<"vec3"> = vec3(0.01, 0.014, 0.023).add(
      mix(uAccent, uSecondary, 0.5).mul(bgGlow)
    ) as Node<"vec3">;

    for (const orb of BOKEH_ORBS) {
      const cx = float((orb.seedX - 0.5) * 2.8)
        .add(sin(t.mul(0.14 + orb.seedY * 0.12).add(orb.index * 2.1)).mul(0.28))
        .add(uMouse.x.mul(orb.depth * 0.18));
      const cy = fract(float(orb.seedY).add(t.mul(0.032 + orb.depth * 0.03)))
        .mul(2.2)
        .sub(1.1)
        .add(uMouse.y.mul(orb.depth * 0.18));

      const dist = length(p.sub(vec2(cx, cy)));
      // Keep WGSL smoothstep edge0 < edge1 strictly ordered
      const disc = float(1.0).sub(
        smoothstep(orb.radius - orb.edge * 0.6, orb.radius + orb.edge, dist)
      );
      const ring = smoothstep(orb.radius - orb.edge * 0.9, orb.radius - orb.edge * 0.25, dist).mul(
        disc
      );
      const fade = float(1.0).sub(smoothstep(0.78, 1.15, abs(cy)));
      const tint = mix(uAccent, uSecondary, orb.seedX);
      const energy = disc.mul(0.032).add(ring.mul(0.048)).mul(fade).mul(orb.depth);
      col = col.add(tint.mul(energy)) as Node<"vec3">;
    }

    const vig = clamp(float(1.04).sub(length(screenUv.sub(0.5)).mul(0.18)), 0.88, 1.0);
    mat.colorNode = col.mul(vig);

    const quad = new THREE.Mesh(planeGeo, mat);
    scene.add(quad);

    const onResize = () => {
      if (!host || !renderer) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      uAspect.value = w / h;
      renderer.setSize(w, h);
    };

    const start = async () => {
      try {
        renderer = new WebGPURenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
        await renderer.init();

        if (disposed) {
          renderer.dispose();
          return;
        }

        const backendName = (renderer.backend as { isWebGPUBackend?: boolean } | undefined)
          ?.isWebGPUBackend
          ? "WebGPU · DX12"
          : "WebGL2 Fallback";
        setRendererBackend(backendName);

        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.style.display = "block";
        host.appendChild(renderer.domElement);
        window.addEventListener("resize", onResize);

        const tick = () => {
          if (disposed || !renderer) return;
          rafId = requestAnimationFrame(tick);
          try {
            smoothPointer.x += (targetPointer.x - smoothPointer.x) * 0.08;
            smoothPointer.y += (targetPointer.y - smoothPointer.y) * 0.08;
            uMouse.value.copy(smoothPointer);
            renderer.render(scene, camera);
          } catch (err) {
            console.warn("[Winton] Background frame warning:", err);
          }
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setRendererBackend("WebGL2 Fallback");
      }
    };

    void start();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", onResize);
      planeGeo.dispose();
      mat.dispose();
      if (renderer) {
        renderer.domElement.remove();
        renderer.dispose();
      }
    };
  }, [animatedBackground, setRendererBackend]);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div ref={hostRef} className="h-full w-full" />
      <div
        className="backdrop-blur-[3px] absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 25% 20%, rgba(var(--winton-accent-rgb), 0.08), transparent 52%), radial-gradient(circle at 80% 75%, rgba(var(--winton-accent-secondary-rgb), 0.08), transparent 50%), rgba(5, 6, 11, 0.28)",
        }}
      />
    </div>
  );
}
