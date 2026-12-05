import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  Lightbulb,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { isGroupVisible, useSceneObjectsStore } from "../stores/useSceneObjectsStore";
import { useWintonStore } from "../stores/useWintonStore";
import type { SceneCameraObject, SceneLightObject, StageActor } from "../types";
import { OutlinerSubmeshTree } from "./OutlinerSubmeshTree";

type DragPayload =
  | { kind: "actor"; id: string }
  | { kind: "light"; id: string }
  | { kind: "camera"; id: string };

const LIGHT_TYPE_LABEL: Record<SceneLightObject["lightType"], string> = {
  point: "Point",
  spot: "Spot",
  sun: "Sun",
  area: "Area",
};

/** Blender-inspired Scene Collection tree with grouping and `+` object insertion menu. */
export function SceneObjectsPanel() {
  const actors = useWintonStore((s) => s.actors);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const setActiveActor = useWintonStore((s) => s.setActiveActor);
  const toggleActorVisible = useWintonStore((s) => s.toggleActorVisible);
  const removeActor = useWintonStore((s) => s.removeActor);

  const groups = useSceneObjectsStore((s) => s.groups);
  const lights = useSceneObjectsStore((s) => s.lights);
  const cameras = useSceneObjectsStore((s) => s.cameras);
  const actorGroupMap = useSceneObjectsStore((s) => s.actorGroupMap);
  const selectedObject = useSceneObjectsStore((s) => s.selectedObject);
  const createGroup = useSceneObjectsStore((s) => s.createGroup);
  const toggleGroupCollapsed = useSceneObjectsStore((s) => s.toggleGroupCollapsed);
  const toggleGroupVisible = useSceneObjectsStore((s) => s.toggleGroupVisible);
  const deleteGroup = useSceneObjectsStore((s) => s.deleteGroup);
  const assignActorToGroup = useSceneObjectsStore((s) => s.assignActorToGroup);
  const addLight = useSceneObjectsStore((s) => s.addLight);
  const updateLight = useSceneObjectsStore((s) => s.updateLight);
  const removeLight = useSceneObjectsStore((s) => s.removeLight);
  const addCamera = useSceneObjectsStore((s) => s.addCamera);
  const updateCamera = useSceneObjectsStore((s) => s.updateCamera);
  const removeCamera = useSceneObjectsStore((s) => s.removeCamera);
  const selectObject = useSceneObjectsStore((s) => s.selectObject);

  const [search, setSearch] = useState("");
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [expandedActors, setExpandedActors] = useState<Record<string, boolean>>({});
  const [dragOverGroupId, setDragOverGroupId] = useState<string | "root" | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(ev.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setAddMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [addMenuOpen]);

  const query = search.trim().toLowerCase();
  const targetInsertGroupId =
    selectedObject?.kind === "group" ? selectedObject.id : null;
  const targetInsertGroup = groups.find((g) => g.id === targetInsertGroupId) ?? null;

  const { groupedItems, rootActors, rootCameras, rootLights } = useMemo(() => {
    const matches = (text: string) => !query || text.toLowerCase().includes(query);

    const visibleActors = actors.filter((a) =>
      matches(`${a.heroName} ${a.skinName} ${a.variantLabel ?? ""} ${a.poseName}`)
    );
    const visibleCameras = cameras.filter((c) => matches(`${c.name} camera ${c.projection}`));
    const visibleLights = lights.filter((l) => matches(`${l.name} light ${l.lightType}`));

    const byGroup = new Map<
      string,
      { actors: StageActor[]; cameras: SceneCameraObject[]; lights: SceneLightObject[] }
    >();
    for (const g of groups) {
      byGroup.set(g.id, { actors: [], cameras: [], lights: [] });
    }

    const rActors: StageActor[] = [];
    for (const a of visibleActors) {
      const gid = actorGroupMap[a.id] ?? null;
      const bucket = gid ? byGroup.get(gid) : undefined;
      if (bucket) bucket.actors.push(a);
      else rActors.push(a);
    }

    const rCameras: SceneCameraObject[] = [];
    for (const c of visibleCameras) {
      const bucket = c.groupId ? byGroup.get(c.groupId) : undefined;
      if (bucket) bucket.cameras.push(c);
      else rCameras.push(c);
    }

    const rLights: SceneLightObject[] = [];
    for (const l of visibleLights) {
      const bucket = l.groupId ? byGroup.get(l.groupId) : undefined;
      if (bucket) bucket.lights.push(l);
      else rLights.push(l);
    }

    return {
      groupedItems: byGroup,
      rootActors: rActors,
      rootCameras: rCameras,
      rootLights: rLights,
    };
  }, [actors, cameras, lights, groups, actorGroupMap, query]);

  const handleDropToGroup = (groupId: string | null, ev: React.DragEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    setDragOverGroupId(null);
    const raw = ev.dataTransfer.getData("application/winton-scene-item");
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as DragPayload;
      if (payload.kind === "actor") assignActorToGroup(payload.id, groupId);
      else if (payload.kind === "light") updateLight(payload.id, { groupId });
      else if (payload.kind === "camera") updateCamera(payload.id, { groupId });
    } catch {
      // ignore malformed drag data
    }
  };

  const startDrag = (ev: React.DragEvent, payload: DragPayload) => {
    ev.dataTransfer.setData("application/winton-scene-item", JSON.stringify(payload));
    ev.dataTransfer.effectAllowed = "move";
  };

  const renderActorRow = (a: StageActor, parentHidden = false) => {
    const isSelected = selectedObject?.kind === "actor" && selectedObject.id === a.id;
    const isExpanded = Boolean(expandedActors[a.id]);
    const effectiveHidden = !a.visible || parentHidden;

    return (
      <div key={a.id}>
        <div
          draggable
          onDragStart={(ev) => startDrag(ev, { kind: "actor", id: a.id })}
          className={`flex items-center gap-1 rounded-md px-0.5 py-0.5 transition-[background-color,color] duration-150 ease-out ${
            isSelected
              ? "bg-sky-500/15 text-white"
              : "text-zinc-300 hover:bg-white/[0.06]"
          }`}
        >
          <button
            type="button"
            title={isExpanded ? "Collapse meshes" : "Expand meshes"}
            aria-label={isExpanded ? `Collapse ${a.heroName} meshes` : `Expand ${a.heroName} meshes`}
            onClick={() =>
              setExpandedActors((prev) => ({ ...prev, [a.id]: !prev[a.id] }))
            }
            className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveActor(a.id);
              selectObject({ kind: "actor", id: a.id, partId: null }, true);
            }}
            className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left transition-[opacity,transform] duration-150 ease-out active:scale-[0.98]"
          >
            <Box
              className={`h-3.5 w-3.5 shrink-0 ${
                a.id === activeActorId ? "text-sky-300" : "text-zinc-400"
              }`}
              aria-hidden="true"
            />
            <span className={`truncate text-[11px] font-medium ${effectiveHidden ? "opacity-45 line-through" : ""}`}>
              {a.heroName} · {a.skinName}
              {a.variantLabel ? ` (${a.variantLabel})` : ""}
            </span>
          </button>

          <button
            type="button"
            title={a.visible ? "Hide mesh object" : "Show mesh object"}
            aria-label={a.visible ? `Hide ${a.heroName}` : `Show ${a.heroName}`}
            onClick={() => toggleActorVisible(a.id)}
            className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
          >
            {a.visible ? (
              <Eye className="h-3 w-3" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3 w-3 text-zinc-500" aria-hidden="true" />
            )}
          </button>

          {actors.length > 1 && (
            <button
              type="button"
              title="Remove character from scene"
              aria-label={`Remove ${a.heroName} from scene`}
              onClick={() => removeActor(a.id)}
              className="rounded p-0.5 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        {isExpanded && (
          <div className="ml-1 border-l border-white/10 pl-1.5 py-1">
            <OutlinerSubmeshTree
              actor={a}
              selectedPartId={
                selectedObject?.kind === "actor" && selectedObject.id === a.id
                  ? selectedObject.partId ?? null
                  : null
              }
              onSelectPart={(partId) => {
                setActiveActor(a.id);
                selectObject({ kind: "actor", id: a.id, partId }, true);
              }}
            />
          </div>
        )}
      </div>
    );
  };

  const renderCameraRow = (cam: SceneCameraObject, parentHidden = false) => {
    const isSelected = selectedObject?.kind === "camera" && selectedObject.id === cam.id;
    const effectiveHidden = !cam.visible || !cam.showGizmo || parentHidden;
    return (
      <div
        key={cam.id}
        draggable
        onDragStart={(ev) => startDrag(ev, { kind: "camera", id: cam.id })}
        className={`flex items-center gap-1 rounded-md px-0.5 py-0.5 transition-[background-color,color] duration-150 ease-out ${
          isSelected
            ? "bg-sky-500/15 text-white"
            : "text-zinc-300 hover:bg-white/[0.06]"
        }`}
      >
        <button
          type="button"
          onClick={() => selectObject({ kind: "camera", id: cam.id }, true)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left transition-[opacity,transform] duration-150 ease-out active:scale-[0.98]"
        >
          <Camera className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
          <span
            className={`truncate text-[11px] font-medium ${
              effectiveHidden ? "opacity-45 line-through" : ""
            }`}
          >
            {cam.name}
          </span>
          <span className="ml-auto shrink-0 text-[10px] text-zinc-500 tabular-nums">
            {Math.round(cam.focalLengthMm)}mm
          </span>
        </button>

        <button
          type="button"
          title="Look through this camera"
          aria-label={`Look through ${cam.name}`}
          onClick={() => {
            selectObject({ kind: "camera", id: cam.id }, true);
            window.dispatchEvent(
              new CustomEvent("winton:scene-camera-look-through", {
                detail: { cameraId: cam.id },
              })
            );
          }}
          className="rounded px-1 py-0.5 text-[9px] font-medium text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-emerald-500/15 hover:text-emerald-200"
        >
          View
        </button>

        <button
          type="button"
          title={cam.showGizmo ? "Hide camera gizmo" : "Show camera gizmo"}
          aria-label={cam.showGizmo ? `Hide ${cam.name}` : `Show ${cam.name}`}
          onClick={() => updateCamera(cam.id, { showGizmo: !cam.showGizmo })}
          className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
        >
          {cam.showGizmo ? (
            <Eye className="h-3 w-3" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3 w-3 text-zinc-500" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          title="Delete camera"
          aria-label={`Delete ${cam.name}`}
          onClick={() => removeCamera(cam.id)}
          className="rounded p-0.5 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
        >
          <Trash2 className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    );
  };

  const renderLightRow = (light: SceneLightObject, parentHidden = false) => {
    const isSelected = selectedObject?.kind === "light" && selectedObject.id === light.id;
    const effectiveHidden = !light.visible || parentHidden;
    return (
      <div
        key={light.id}
        draggable
        onDragStart={(ev) => startDrag(ev, { kind: "light", id: light.id })}
        className={`flex items-center gap-1 rounded-md px-0.5 py-0.5 transition-[background-color,color] duration-150 ease-out ${
          isSelected
            ? "bg-sky-500/15 text-white"
            : "text-zinc-300 hover:bg-white/[0.06]"
        }`}
      >
        <button
          type="button"
          onClick={() => selectObject({ kind: "light", id: light.id }, true)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left transition-[opacity,transform] duration-150 ease-out active:scale-[0.98]"
        >
          <Lightbulb
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: light.color }}
            aria-hidden="true"
          />
          <span
            className={`truncate text-[11px] font-medium ${
              effectiveHidden ? "opacity-45 line-through" : ""
            }`}
          >
            {light.name}
          </span>
          <span className="ml-auto shrink-0 text-[10px] text-zinc-500">
            {LIGHT_TYPE_LABEL[light.lightType]}
          </span>
        </button>

        <button
          type="button"
          title={light.visible ? "Turn light off" : "Turn light on"}
          aria-label={light.visible ? `Turn off ${light.name}` : `Turn on ${light.name}`}
          onClick={() => updateLight(light.id, { visible: !light.visible })}
          className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
        >
          {light.visible ? (
            <Eye className="h-3 w-3" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3 w-3 text-zinc-500" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          title="Delete light"
          aria-label={`Delete ${light.name}`}
          onClick={() => removeLight(light.id)}
          className="rounded p-0.5 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
        >
          <Trash2 className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-[210px] space-y-2.5">
      {/* Search + Insert (+) Toolbar */}
      <div className="relative flex items-center gap-1.5" ref={addMenuRef}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-white/10 bg-black/35 px-2 py-1">
          <Search className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter scene objects..."
            className="w-full bg-transparent text-[11px] text-zinc-200 placeholder-zinc-500 outline-none"
          />
        </div>

        <button
          type="button"
          title="Add object to scene"
          aria-label="Add object to scene"
          aria-expanded={addMenuOpen}
          onClick={() => setAddMenuOpen((open) => !open)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
            addMenuOpen
              ? "border-sky-400/50 bg-sky-500/20 text-white"
              : "border-white/15 bg-white/[0.06] text-zinc-200 hover:bg-white/12 hover:text-white"
          }`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {addMenuOpen && (
          <div
            role="menu"
            aria-label="Insert scene object"
            style={{
              "--winton-grad-angle": "170deg",
              "--winton-grad-s1": "8%",
              "--winton-grad-s2": "48%",
              "--winton-grad-s3": "102%",
            } as React.CSSProperties}
            className="winton-glass-elevated winton-fresnel-ring absolute right-0 top-full z-30 mt-1.5 w-52 rounded-xl"
          >
            <div className="overflow-hidden rounded-[inherit] p-1 space-y-0.5">
              <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
                Add to {targetInsertGroup ? targetInsertGroup.name : "Scene Collection"}
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  addCamera(targetInsertGroupId);
                  setAddMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-zinc-200 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <Camera className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">Camera</div>
                  <div className="text-[9px] text-zinc-400">3D framing camera</div>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  addLight(targetInsertGroupId);
                  setAddMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-zinc-200 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">Light</div>
                  <div className="text-[9px] text-zinc-400">Point / Spot / Sun / Area</div>
                </div>
              </button>

              <div className="my-1 border-t border-white/10" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  createGroup();
                  setAddMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-zinc-200 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">Collection</div>
                  <div className="text-[9px] text-zinc-400">Group scene objects</div>
                </div>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collections (Groups) + Root Items */}
      <div
        onDragOver={(ev) => {
          ev.preventDefault();
          setDragOverGroupId("root");
        }}
        onDragLeave={() => setDragOverGroupId(null)}
        onDrop={(ev) => handleDropToGroup(null, ev)}
        className={`space-y-0.5 rounded-md transition-[background-color] duration-150 ease-out ${
          dragOverGroupId === "root" ? "bg-sky-500/10" : ""
        }`}
      >
        {groups.map((grp) => {
          const items = groupedItems.get(grp.id) ?? { actors: [], cameras: [], lights: [] };
          const memberCount = items.actors.length + items.cameras.length + items.lights.length;
          const isGroupSelected =
            selectedObject?.kind === "group" && selectedObject.id === grp.id;
          const groupVis = isGroupVisible(groups, grp.id);

          return (
            <div
              key={grp.id}
              onDragOver={(ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                setDragOverGroupId(grp.id);
              }}
              onDragLeave={() => setDragOverGroupId(null)}
              onDrop={(ev) => handleDropToGroup(grp.id, ev)}
              className={`rounded-md transition-[background-color] duration-150 ease-out ${
                dragOverGroupId === grp.id ? "bg-sky-500/15" : ""
              }`}
            >
              <div
                className={`flex items-center gap-1 rounded-md px-0.5 py-0.5 transition-[background-color,color] duration-150 ease-out ${
                  isGroupSelected
                    ? "bg-sky-500/15 text-white"
                    : "text-zinc-300 hover:bg-white/[0.06]"
                }`}
              >
                <button
                  type="button"
                  title={grp.collapsed ? "Expand collection" : "Collapse collection"}
                  aria-label={grp.collapsed ? `Expand ${grp.name}` : `Collapse ${grp.name}`}
                  onClick={() => toggleGroupCollapsed(grp.id)}
                  className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                >
                  {grp.collapsed ? (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => selectObject({ kind: "group", id: grp.id }, true)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left transition-[opacity,transform] duration-150 ease-out active:scale-[0.98]"
                >
                  {grp.collapsed ? (
                    <Folder className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                  ) : (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                  )}
                  <span
                    className={`truncate text-[11px] font-medium ${
                      groupVis ? "text-zinc-200" : "text-zinc-500 line-through"
                    }`}
                  >
                    {grp.name}
                  </span>
                  <span className="ml-auto shrink-0 text-[10px] text-zinc-500 tabular-nums">
                    {memberCount}
                  </span>
                </button>

                <button
                  type="button"
                  title={grp.visible ? "Hide collection" : "Show collection"}
                  aria-label={grp.visible ? `Hide ${grp.name}` : `Show ${grp.name}`}
                  onClick={() => toggleGroupVisible(grp.id)}
                  className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                >
                  {grp.visible ? (
                    <Eye className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3 w-3 text-zinc-500" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  title="Delete collection (keeps objects)"
                  aria-label={`Delete ${grp.name}`}
                  onClick={() => deleteGroup(grp.id)}
                  className="rounded p-0.5 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              {!grp.collapsed && (
                <div className="ml-1 space-y-0.5 border-l border-white/10 pl-1.5 py-0.5">
                  {items.actors.map((a) => renderActorRow(a, !groupVis))}
                  {items.cameras.map((c) => renderCameraRow(c, !groupVis))}
                  {items.lights.map((l) => renderLightRow(l, !groupVis))}
                  {memberCount === 0 && (
                    <div className="px-2 py-1 text-[10px] text-zinc-500">
                      Drag objects here or assign from properties
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {rootActors.map((a) => renderActorRow(a, false))}
        {rootCameras.map((c) => renderCameraRow(c, false))}
        {rootLights.map((l) => renderLightRow(l, false))}

        {rootActors.length === 0 &&
          rootCameras.length === 0 &&
          rootLights.length === 0 &&
          groups.length === 0 && (
            <div className="px-2 py-2 text-center text-[11px] text-zinc-500">
              No scene objects match &quot;{search}&quot;.
            </div>
          )}
      </div>
    </div>
  );
}
