import { useId } from "react";

export type WintonLogoVariant = "minimal" | "frosted";

interface WintonLogoProps {
  variant?: WintonLogoVariant;
  className?: string;
}

/**
 * Official Winton armless thin-rimmed rectangular glasses mark.
 * Supports both `"minimal"` (currentColor crisp vector) and `"frosted"` (brushed silver & glass sheen).
 */
export function WintonLogo({ variant = "minimal", className = "h-5 w-auto" }: WintonLogoProps) {
  const uid = useId().replace(/:/g, "");

  if (variant === "frosted") {
    const frameId = `wf_${uid}`;
    const lensId = `wl_${uid}`;
    const sheenId = `ws_${uid}`;
    const clipLId = `wcl_${uid}`;
    const clipRId = `wcr_${uid}`;

    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 380 100"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={frameId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>
          <linearGradient id={lensId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d8e0eb" stopOpacity="0.92" />
            <stop offset="55%" stopColor="#9aa7b8" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#64748b" stopOpacity="0.72" />
          </linearGradient>
          <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipLId}>
            <rect x="19" y="19" width="152" height="62" rx="8" />
          </clipPath>
          <clipPath id={clipRId}>
            <rect x="209" y="19" width="152" height="62" rx="8" />
          </clipPath>
        </defs>

        <rect x="12" y="12" width="166" height="76" rx="13" fill={`url(#${frameId})`} />
        <rect x="202" y="12" width="166" height="76" rx="13" fill={`url(#${frameId})`} />
        <rect x="174" y="24" width="32" height="10" rx="2.5" fill={`url(#${frameId})`} />

        <rect x="17" y="17" width="156" height="66" rx="10" fill="#06080e" />
        <rect x="207" y="17" width="156" height="66" rx="10" fill="#06080e" />

        <rect x="19" y="19" width="152" height="62" rx="8" fill={`url(#${lensId})`} />
        <rect x="209" y="19" width="152" height="62" rx="8" fill={`url(#${lensId})`} />

        <polygon points="34,84 102,16 148,16 80,84" fill={`url(#${sheenId})`} clipPath={`url(#${clipLId})`} />
        <polygon points="224,84 292,16 338,16 270,84" fill={`url(#${sheenId})`} clipPath={`url(#${clipRId})`} />
      </svg>
    );
  }

  const clipLId = `wml_${uid}`;
  const clipRId = `wmr_${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 380 100"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipLId}>
          <rect x="19" y="19" width="152" height="62" rx="7" />
        </clipPath>
        <clipPath id={clipRId}>
          <rect x="209" y="19" width="152" height="62" rx="7" />
        </clipPath>
      </defs>

      <path
        fill="currentColor"
        fillRule="evenodd"
        d="
          M 25 12 H 165 A 13 13 0 0 1 178 25 V 75 A 13 13 0 0 1 165 88 H 25 A 13 13 0 0 1 12 75 V 25 A 13 13 0 0 1 25 12 Z
          M 26 19 A 7 7 0 0 0 19 26 V 74 A 7 7 0 0 0 26 81 H 164 A 7 7 0 0 0 171 74 V 26 A 7 7 0 0 0 164 19 Z
          M 215 12 H 355 A 13 13 0 0 1 368 25 V 75 A 13 13 0 0 1 355 88 H 215 A 13 13 0 0 1 202 75 V 25 A 13 13 0 0 1 215 12 Z
          M 216 19 A 7 7 0 0 0 209 26 V 74 A 7 7 0 0 0 216 81 H 354 A 7 7 0 0 0 361 74 V 26 A 7 7 0 0 0 354 19 Z
        "
      />
      <rect x="175" y="24" width="30" height="9" fill="currentColor" />

      <polygon points="38,83 96,17 120,17 62,83" fill="currentColor" fillOpacity="0.16" clipPath={`url(#${clipLId})`} />
      <polygon points="84,83 142,17 154,17 96,83" fill="currentColor" fillOpacity="0.10" clipPath={`url(#${clipLId})`} />
      <polygon points="228,83 286,17 310,17 252,83" fill="currentColor" fillOpacity="0.16" clipPath={`url(#${clipRId})`} />
      <polygon points="274,83 332,17 344,17 286,83" fill="currentColor" fillOpacity="0.10" clipPath={`url(#${clipRId})`} />
    </svg>
  );
}
