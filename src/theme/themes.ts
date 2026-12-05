export interface WintonTheme {
  id: string;
  name: string;
  accent: string;
  secondary: string;
}

export const WINTON_THEMES: WintonTheme[] = [
  {
    id: "winton-cyan",
    name: "Winton Cyan",
    accent: "#38bdf8",
    secondary: "#818cf8",
  },
  {
    id: "overwatch-amber",
    name: "Overwatch Amber",
    accent: "#f59e0b",
    secondary: "#fb923c",
  },
  {
    id: "obsidian-silver",
    name: "Obsidian Silver",
    accent: "#e4e4e7",
    secondary: "#94a3b8",
  },
  {
    id: "sakura-rose",
    name: "Sakura Rose",
    accent: "#fb7185",
    secondary: "#c084fc",
  },
  {
    id: "emerald-pulse",
    name: "Emerald Pulse",
    accent: "#34d399",
    secondary: "#2dd4bf",
  },
];

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r || 228, g || 228, b || 231];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  return [228, 228, 231];
}

export function resolveThemeColors(themeId: string, customAccent: string) {
  if (themeId === "custom") {
    return {
      accent: customAccent || "#e4e4e7",
      secondary: "#94a3b8",
    };
  }
  const defaultTheme = WINTON_THEMES.find((t) => t.id === "obsidian-silver") ?? WINTON_THEMES[0];
  const found = WINTON_THEMES.find((t) => t.id === themeId) ?? defaultTheme;
  return {
    accent: found.accent,
    secondary: found.secondary,
  };
}

export function applyThemeToDom(themeId: string, customAccent: string) {
  const { accent, secondary } = resolveThemeColors(themeId, customAccent);
  const [r, g, b] = hexToRgbTuple(accent);
  const [sr, sg, sb] = hexToRgbTuple(secondary);
  const root = document.documentElement;
  root.style.setProperty("--winton-accent", accent);
  root.style.setProperty("--winton-accent-rgb", `${r}, ${g}, ${b}`);
  root.style.setProperty("--winton-accent-secondary", secondary);
  root.style.setProperty("--winton-accent-secondary-rgb", `${sr}, ${sg}, ${sb}`);
}
