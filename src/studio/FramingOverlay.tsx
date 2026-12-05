import { memo, useEffect, useState } from "react";
import { useWintonStore } from "../stores/useWintonStore";
import { parseAspectRatio } from "../types";

export const FramingOverlay = memo(function FramingOverlay() {
  const aspectRatio = useWintonStore((s) => s.cameraOptics.aspectRatio);
  const maskOpacity = useWintonStore((s) => s.cameraOptics.maskOpacity);
  const framingGuide = useWintonStore((s) => s.cameraOptics.framingGuide);

  const [size, setSize] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  if (aspectRatio === "free" && framingGuide === "none") {
    return null;
  }

  const vw = Math.max(1, size.w);
  const vh = Math.max(1, size.h);
  const targetAspect = parseAspectRatio(aspectRatio);

  let fw = vw;
  let fh = vh;
  if (targetAspect !== null) {
    const viewAspect = vw / vh;
    if (viewAspect > targetAspect) {
      fh = vh;
      fw = Math.round(fh * targetAspect);
    } else {
      fw = vw;
      fh = Math.round(fw / targetAspect);
    }
  }
  const fx = Math.round((vw - fw) * 0.5);
  const fy = Math.round((vh - fh) * 0.5);

  const matteColor = `rgba(3, 5, 10, ${Math.max(0, Math.min(1, maskOpacity))})`;
  const lineColor = "rgba(255, 255, 255, 0.32)";

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none">
      {/* Aspect Ratio Letterbox / Pillarbox Matte */}
      {targetAspect !== null && (
        <>
          {fy > 0 && (
            <>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: vw,
                  height: fy,
                  backgroundColor: matteColor,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: fy + fh,
                  width: vw,
                  height: vh - (fy + fh),
                  backgroundColor: matteColor,
                }}
              />
            </>
          )}
          {fx > 0 && (
            <>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: fy,
                  width: fx,
                  height: fh,
                  backgroundColor: matteColor,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: fx + fw,
                  top: fy,
                  width: vw - (fx + fw),
                  height: fh,
                  backgroundColor: matteColor,
                }}
              />
            </>
          )}
          <div
            style={{
              position: "absolute",
              left: fx,
              top: fy,
              width: fw,
              height: fh,
              border: "1px solid rgba(255, 255, 255, 0.24)",
            }}
          />
        </>
      )}

      {/* SVG Composition Guide inside active frame */}
      {framingGuide !== "none" && (
        <svg
          width={fw}
          height={fh}
          viewBox={`0 0 ${fw} ${fh}`}
          style={{ position: "absolute", left: fx, top: fy }}
        >
          {framingGuide === "thirds" && (
            <>
              <line x1={fw / 3} y1={0} x2={fw / 3} y2={fh} stroke={lineColor} strokeWidth={1} />
              <line
                x1={(fw * 2) / 3}
                y1={0}
                x2={(fw * 2) / 3}
                y2={fh}
                stroke={lineColor}
                strokeWidth={1}
              />
              <line x1={0} y1={fh / 3} x2={fw} y2={fh / 3} stroke={lineColor} strokeWidth={1} />
              <line
                x1={0}
                y1={(fh * 2) / 3}
                x2={fw}
                y2={(fh * 2) / 3}
                stroke={lineColor}
                strokeWidth={1}
              />
            </>
          )}

          {framingGuide === "golden" && (
            <>
              <line
                x1={fw * 0.382}
                y1={0}
                x2={fw * 0.382}
                y2={fh}
                stroke={lineColor}
                strokeWidth={1}
              />
              <line
                x1={fw * 0.618}
                y1={0}
                x2={fw * 0.618}
                y2={fh}
                stroke={lineColor}
                strokeWidth={1}
              />
              <line
                x1={0}
                y1={fh * 0.382}
                x2={fw}
                y2={fh * 0.382}
                stroke={lineColor}
                strokeWidth={1}
              />
              <line
                x1={0}
                y1={fh * 0.618}
                x2={fw}
                y2={fh * 0.618}
                stroke={lineColor}
                strokeWidth={1}
              />
            </>
          )}

          {framingGuide === "crosshair" && (
            <>
              <rect
                x={fw * 0.05}
                y={fh * 0.05}
                width={fw * 0.9}
                height={fh * 0.9}
                fill="none"
                stroke={lineColor}
                strokeDasharray="6 4"
                strokeWidth={1}
              />
              <rect
                x={fw * 0.1}
                y={fh * 0.1}
                width={fw * 0.8}
                height={fh * 0.8}
                fill="none"
                stroke={lineColor}
                strokeDasharray="3 4"
                strokeWidth={1}
              />
              <line
                x1={fw * 0.5 - 14}
                y1={fh * 0.5}
                x2={fw * 0.5 + 14}
                y2={fh * 0.5}
                stroke={lineColor}
                strokeWidth={1.25}
              />
              <line
                x1={fw * 0.5}
                y1={fh * 0.5 - 14}
                x2={fw * 0.5}
                y2={fh * 0.5 + 14}
                stroke={lineColor}
                strokeWidth={1.25}
              />
            </>
          )}

          {framingGuide === "diagonal" && (
            <>
              <line x1={0} y1={0} x2={fw} y2={fh} stroke={lineColor} strokeWidth={1} />
              <line x1={fw} y1={0} x2={0} y2={fh} stroke={lineColor} strokeWidth={1} />
            </>
          )}
        </svg>
      )}
    </div>
  );
});
