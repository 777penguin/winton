import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Move,
  PanelLeft,
  PanelRight,
  Pin,
  PinOff,
  X,
} from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { FloatingWindowState, ToolWindowId } from "../types";

const WINDOW_GRADIENT_PROFILES: Record<
  ToolWindowId,
  { angle: string; s1: string; s2: string; s3: string }
> = {
  heroes: { angle: "130deg", s1: "-10%", s2: "26%", s3: "84%" },
  outliner: { angle: "164deg", s1: "14%", s2: "58%", s3: "112%" },
  posing: { angle: "206deg", s1: "4%", s2: "46%", s3: "96%" },
  lighting: { angle: "178deg", s1: "22%", s2: "66%", s3: "118%" },
  shaders: { angle: "224deg", s1: "8%", s2: "50%", s3: "102%" },
  camera: { angle: "146deg", s1: "-6%", s2: "38%", s3: "116%" },
  capture: { angle: "194deg", s1: "16%", s2: "52%", s3: "98%" },
  perf: { angle: "120deg", s1: "20%", s2: "62%", s3: "106%" },
};

interface FloatingWindowProps {
  win: FloatingWindowState;
  children: ReactNode;
  footer?: ReactNode;
}

interface ContextMenuState {
  x: number;
  y: number;
  rectLeft: number;
  rectTop: number;
}

export function FloatingWindow({ win, children, footer }: FloatingWindowProps) {
  const focusWindow = useWintonStore((s) => s.focusWindow);
  const updateWindow = useWintonStore((s) => s.updateWindow);
  const toggleWindow = useWintonStore((s) => s.toggleWindow);

  const sectionRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dockHeightCustom, setDockHeightCustom] = useState(false);

  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    winX: number;
    winY: number;
  } | null>(null);

  const resizeStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    width: number;
    height: number;
  } | null>(null);

  const isDocked = win.pinned === "left" || win.pinned === "right";

  useEffect(() => {
    if (!isDocked || win.collapsed) {
      setDockHeightCustom(false);
    }
  }, [isDocked, win.collapsed]);

  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setContextMenu(null);
    };
    const onClose = () => setContextMenu(null);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [contextMenu]);

  if (!win.open) return null;

  const onHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    focusWindow(win.id);

    const rect = sectionRef.current?.getBoundingClientRect();
    const startX = isDocked && rect ? rect.left : win.x;
    const startY = isDocked && rect ? rect.top : win.y;

    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      winX: startX,
      winY: startY,
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (!dragStartRef.current) return;
      const dx = moveEvent.clientX - dragStartRef.current.pointerX;
      const dy = moveEvent.clientY - dragStartRef.current.pointerY;
      const nextX = Math.max(8, Math.min(window.innerWidth - 180, dragStartRef.current.winX + dx));
      const nextY = Math.max(58, Math.min(window.innerHeight - 64, dragStartRef.current.winY + dy));
      updateWindow(win.id, {
        pinned: win.pinned === "floating" ? "floating" : "none",
        x: nextX,
        y: nextY,
      });
    };

    const onUp = () => {
      dragStartRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    focusWindow(win.id);

    const rect = sectionRef.current?.getBoundingClientRect();
    const startWidth = rect ? Math.round(rect.width) : win.width;
    const startHeight = rect ? Math.round(rect.height) : win.height;
    if (isDocked) setDockHeightCustom(true);

    resizeStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      width: startWidth,
      height: startHeight,
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (!resizeStartRef.current) return;
      const dw = moveEvent.clientX - resizeStartRef.current.pointerX;
      const dh = moveEvent.clientY - resizeStartRef.current.pointerY;
      updateWindow(win.id, {
        width: Math.max(260, Math.min(560, resizeStartRef.current.width + dw)),
        height: Math.max(
          180,
          Math.min(window.innerHeight - 100, resizeStartRef.current.height + dh)
        ),
      });
    };

    const onUp = () => {
      resizeStartRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onWindowContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable='true']")) return;
    e.preventDefault();
    e.stopPropagation();
    focusWindow(win.id);
    const rect = sectionRef.current?.getBoundingClientRect();
    const menuW = 192;
    const menuH = 224;
    const x = Math.max(8, Math.min(window.innerWidth - menuW - 8, e.clientX));
    const y = Math.max(8, Math.min(window.innerHeight - menuH - 8, e.clientY));
    setContextMenu({
      x,
      y,
      rectLeft: rect ? Math.max(8, Math.min(window.innerWidth - 180, rect.left)) : win.x,
      rectTop: rect ? Math.max(58, Math.min(window.innerHeight - 64, rect.top)) : win.y,
    });
  };

  const applyDockAction = (mode: FloatingWindowState["pinned"]) => {
    if (!contextMenu) return;
    if (isDocked && (mode === "none" || mode === "floating")) {
      updateWindow(win.id, {
        pinned: mode,
        x: contextMenu.rectLeft,
        y: contextMenu.rectTop,
      });
    } else {
      updateWindow(win.id, { pinned: mode });
    }
    setContextMenu(null);
  };

  const grad = WINDOW_GRADIENT_PROFILES[win.id];
  const gradVars = {
    "--winton-grad-angle": grad.angle,
    "--winton-grad-s1": grad.s1,
    "--winton-grad-s2": grad.s2,
    "--winton-grad-s3": grad.s3,
  } as CSSProperties;

  const style: CSSProperties = isDocked
    ? {
        position: "relative",
        width: win.width,
        height: !win.collapsed && dockHeightCustom ? win.height : undefined,
        maxHeight: win.collapsed ? undefined : "calc(100vh - 9.5rem)",
        zIndex: win.zIndex,
        ...gradVars,
      }
    : {
        position: "fixed",
        left: win.x,
        top: win.y,
        width: win.width,
        height: win.collapsed ? undefined : win.height,
        zIndex: win.zIndex,
        ...gradVars,
      };

  return (
    <section
      ref={sectionRef}
      data-winton-floating-window={win.id}
      onPointerDown={() => focusWindow(win.id)}
      onContextMenu={onWindowContextMenu}
      style={style}
      className={`pointer-events-auto relative flex flex-col rounded-2xl winton-glass-elevated transition-shadow ${
        win.pinned === "floating" ? "winton-fresnel-ring" : ""
      }`}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[inherit]">
        {/* Draggable Titlebar */}
        <div
          onPointerDown={onHeaderPointerDown}
          className="flex cursor-grab items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2 active:cursor-grabbing select-none"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: "var(--winton-accent)" }}
            />
            <h3 className="truncate text-xs font-semibold tracking-wide text-zinc-100 text-balance">
              {win.title}
            </h3>
          </div>

          <div className="flex items-center gap-0.5 text-zinc-400">
            <button
              type="button"
              title={win.collapsed ? "Expand" : "Collapse"}
              aria-label={win.collapsed ? "Expand" : "Collapse"}
              onClick={() => updateWindow(win.id, { collapsed: !win.collapsed })}
              className="flex h-6 w-6 items-center justify-center rounded-md transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
            >
              <span className="winton-icon-swap h-3.5 w-3.5" aria-hidden="true">
                <ChevronDown className="h-3.5 w-3.5" data-active={win.collapsed} />
                <ChevronUp className="h-3.5 w-3.5" data-active={!win.collapsed} />
              </span>
            </button>
            <button
              type="button"
              title="Close Window"
              aria-label="Close Window"
              onClick={() => toggleWindow(win.id)}
              className="flex h-6 w-6 items-center justify-center rounded-md transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        {!win.collapsed && (
          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs text-zinc-200 winton-scroll">
            {children}
          </div>
        )}

        {/* Pinned Footer */}
        {!win.collapsed && footer && (
          <div className="shrink-0 border-t border-white/10 px-3 py-2.5">{footer}</div>
        )}
      </div>

      {/* Default Resize Handle (always bottom-right across docked and floating windows) */}
      {!win.collapsed && (
        <div
          onPointerDown={onResizePointerDown}
          title="Drag to resize"
          aria-label={`Resize ${win.title}`}
          className="absolute right-0.5 bottom-0.5 z-10 h-3.5 w-3.5 cursor-nwse-resize rounded-br-[14px]"
          style={{
            background:
              "linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.28) 50%, transparent 62%)",
          }}
        />
      )}

      {/* Right-Click Dock Context Menu */}
      {contextMenu &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`${win.title} window actions`}
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              "--winton-grad-angle": "152deg",
              "--winton-grad-s1": "10%",
              "--winton-grad-s2": "50%",
              "--winton-grad-s3": "100%",
            } as CSSProperties}
            className="winton-glass-elevated winton-fresnel-ring fixed z-[9999] w-48 rounded-xl"
          >
            <div className="overflow-hidden rounded-[inherit] p-1 space-y-0.5 text-[11px] text-zinc-200">
              <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
                Dock &amp; Layout
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => applyDockAction("left")}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <PanelLeft className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Dock Left
                </span>
                {win.pinned === "left" && (
                  <Check className="h-3 w-3 text-sky-300" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => applyDockAction("right")}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <PanelRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Dock Right
                </span>
                {win.pinned === "right" && (
                  <Check className="h-3 w-3 text-sky-300" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => applyDockAction("none")}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Move className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  Float Window
                </span>
                {win.pinned === "none" && (
                  <Check className="h-3 w-3 text-sky-300" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  applyDockAction(win.pinned === "floating" ? "none" : "floating")
                }
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  {win.pinned === "floating" ? (
                    <PinOff className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  ) : (
                    <Pin className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  )}
                  {win.pinned === "floating" ? "Unpin Floating" : "Pin Floating"}
                </span>
                {win.pinned === "floating" && (
                  <Check className="h-3 w-3 text-sky-300" aria-hidden="true" />
                )}
              </button>

              <div className="my-1 border-t border-white/10" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  updateWindow(win.id, { collapsed: !win.collapsed });
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                {win.collapsed ? (
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                )}
                {win.collapsed ? "Expand" : "Collapse"}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  toggleWindow(win.id);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-rose-200 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Close Window
              </button>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
