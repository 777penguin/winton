import { useState } from "react";
import { WINTON_THEMES } from "../theme/themes";
import { useWintonStore } from "../stores/useWintonStore";

interface ThemeSwitcherProps {
  compact?: boolean;
}

export function ThemeSwitcher(_props: ThemeSwitcherProps) {
  const [expanded, setExpanded] = useState(false);
  const themeId = useWintonStore((s) => s.config.themeId);
  const customAccent = useWintonStore((s) => s.config.customAccent);
  const setTheme = useWintonStore((s) => s.setTheme);

  return (
    <div
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      onFocus={() => setExpanded(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setExpanded(false);
        }
      }}
      className="flex items-center rounded-full border border-white/10 bg-black/35 p-1 backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-200 ease-out"
    >
      {/* 5 solid swatches slide out cleanly to the left on hover/focus */}
      <div
        className={`flex items-center gap-0.5 overflow-hidden transition-[max-width,opacity,padding] duration-200 ease-out ${
          expanded
            ? "pointer-events-auto max-w-[176px] pl-0.5 pr-1.5 opacity-100"
            : "pointer-events-none max-w-0 pl-0 pr-0 opacity-0"
        }`}
      >
        {WINTON_THEMES.map((t, idx) => {
          const active = themeId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              title={t.name}
              aria-label={`Select ${t.name} theme`}
              aria-pressed={active}
              tabIndex={expanded ? 0 : -1}
              onClick={() => void setTheme(t.id)}
              style={{
                transitionDelay: expanded ? `${(WINTON_THEMES.length - 1 - idx) * 25}ms` : "0ms",
              }}
              className={`group flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-[transform,opacity] duration-150 ease-out active:scale-[0.96] ${
                expanded ? "translate-x-0 scale-100 opacity-100" : "translate-x-3 scale-75 opacity-0"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-4 w-4 rounded-full transition-transform duration-150 ease-out ${
                  active
                    ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-950"
                    : "opacity-85 group-hover:scale-110 group-hover:opacity-100"
                }`}
                style={{ backgroundColor: t.accent }}
              />
            </button>
          );
        })}
      </div>

      {/* Anchored Color Wheel */}
      <label
        title="Custom Accent Color"
        className="group relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform duration-150 ease-out active:scale-[0.96]"
      >
        <span
          aria-hidden="true"
          className={`relative flex h-4 w-4 items-center justify-center overflow-hidden rounded-full border border-white/30 transition-transform duration-150 ease-out group-hover:scale-110 ${
            themeId === "custom" ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-950" : ""
          }`}
          style={{
            background:
              "conic-gradient(from 0deg, #38bdf8, #818cf8, #fb7185, #f59e0b, #34d399, #38bdf8)",
          }}
        >
          {themeId === "custom" && (
            <span
              className="h-1.5 w-1.5 rounded-full border border-white/70 shadow-sm"
              style={{ backgroundColor: customAccent }}
            />
          )}
        </span>
        <input
          type="color"
          value={customAccent}
          onChange={(e) => void setTheme("custom", e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Custom theme accent color"
        />
      </label>
    </div>
  );
}
