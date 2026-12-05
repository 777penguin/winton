import { memo, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Eye, EyeOff, Search } from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { StageActor } from "../types";

const CORE_GROUP_ORDER = [
  "Body & Armor",
  "Hair",
  "Eyes & Glass",
  "Decals & VFX",
  "Weapons",
  "Cockpit",
] as const;

function classifyCoreGroup(part: StageActor["parts"][number]): string {
  if (part.attachmentGroup) return part.attachmentGroup;
  if (part.partGroup === "Weapons") return "Weapons";
  if (part.partGroup === "Cockpit") return "Cockpit";
  if (part.shaderKind === "Hair") return "Hair";
  if (part.shaderKind === "Eyes" || part.shaderKind === "Glass / Visor") {
    return "Eyes & Glass";
  }
  if (part.shaderKind === "Decal / VFX") return "Decals & VFX";
  return "Body & Armor";
}

function attachmentSortRank(name: string): number {
  if (name.startsWith("Torso Attachment")) return 0;
  if (name.startsWith("Head Attachment")) return 1;
  if (name.startsWith("Lower Attachment")) return 2;
  if (name.startsWith("Attached Prop")) return 3;
  return 4;
}

function emitHighlight(actorId: string, partId: string | null) {
  window.dispatchEvent(
    new CustomEvent("winton:highlight-submesh", {
      detail: { actorId, partId },
    })
  );
}

export const OutlinerSubmeshTree = memo(function OutlinerSubmeshTree({
  actor,
  selectedPartId,
  onSelectPart,
}: {
  actor: StageActor;
  selectedPartId?: string | null;
  onSelectPart?: (partId: string) => void;
}) {
  const toggleActorPart = useWintonStore((s) => s.toggleActorPart);
  const setActorPartsVisibility = useWintonStore((s) => s.setActorPartsVisibility);
  const soloActorPart = useWintonStore((s) => s.soloActorPart);
  const showAllActorParts = useWintonStore((s) => s.showAllActorParts);

  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    return () => emitHighlight(actor.id, null);
  }, [actor.id]);

  const query = search.trim().toLowerCase();

  const { groups, attachmentIds, allAttachmentsHidden, hiddenCount, visibleCount } = useMemo(() => {
    const map = new Map<string, StageActor["parts"]>();
    const attNames = new Set<string>();
    const attIds: string[] = [];
    let hidden = 0;
    let vis = 0;

    for (const p of actor.parts) {
      if (p.visible) vis++;
      else hidden++;

      if (p.attachmentGroup) {
        attNames.add(p.attachmentGroup);
        attIds.push(p.id);
      }

      if (query) {
        const hay = `${p.label} ${p.partGroup ?? ""} ${p.attachmentGroup ?? ""} ${p.region ?? ""} ${
          p.shaderKind ?? ""
        }`.toLowerCase();
        if (!hay.includes(query)) continue;
      }

      const grp = classifyCoreGroup(p);
      const list = map.get(grp);
      if (list) list.push(p);
      else map.set(grp, [p]);
    }

    const sortedAttGroups = [...attNames]
      .filter((g) => map.has(g))
      .sort((a, b) => {
        const ra = attachmentSortRank(a);
        const rb = attachmentSortRank(b);
        return ra !== rb ? ra - rb : a.localeCompare(b, undefined, { numeric: true });
      });

    const coreGroups = CORE_GROUP_ORDER.filter((g) => map.has(g));
    const orderedNames = [...sortedAttGroups, ...coreGroups];
    const ordered = orderedNames.map((g) => ({
      name: g,
      isAttachment: attNames.has(g),
      items: map.get(g)!,
    }));

    const attHidden =
      attIds.length > 0 &&
      attIds.every((id) => !actor.parts.find((p) => p.id === id)?.visible);

    return {
      groups: ordered,
      attachmentIds: attIds,
      allAttachmentsHidden: attHidden,
      hiddenCount: hidden,
      visibleCount: vis,
    };
  }, [actor.parts, query]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 tabular-nums">
          Meshes &amp; Attachments ({visibleCount}/{actor.parts.length})
        </span>
        <div className="flex items-center gap-1">
          {attachmentIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setActorPartsVisibility(actor.id, attachmentIds, allAttachmentsHidden)
              }
              className={`rounded-md border px-1.5 py-0.5 text-[10px] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                allAttachmentsHidden
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                  : "border-white/10 bg-black/35 text-zinc-300 hover:bg-white/10 hover:text-white"
              }`}
              title="Toggle all skeletal attachments and child props"
            >
              {allAttachmentsHidden ? "Show Attachments" : "Hide Attachments"}
            </button>
          )}
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => showAllActorParts(actor.id)}
              className="rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-sky-500/25"
            >
              Show All
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/35 px-2 py-1">
        <Search className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden="true" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter meshes, attachments, materials..."
          className="w-full bg-transparent text-[11px] text-zinc-200 placeholder-zinc-500 outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="text-[10px] text-zinc-500 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:text-white"
          >
            Clear
          </button>
        )}
      </div>

      <div
        className="space-y-1.5"
        onMouseLeave={() => emitHighlight(actor.id, null)}
      >
        {groups.map((grp) => {
          const isCollapsed = !expanded[grp.name] && !query;
          const grpVisCount = grp.items.filter((i) => i.visible).length;
          const allVis = grpVisCount === grp.items.length;
          const grpIds = grp.items.map((i) => i.id);

          return (
            <div
              key={grp.name}
              className={`rounded-xl border overflow-hidden ${
                grp.isAttachment
                  ? "border-sky-400/20 bg-sky-950/15"
                  : "border-white/10 bg-black/25"
              }`}
            >
              <div className="flex items-center justify-between gap-1 bg-white/[0.03] px-1.5 py-1">
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [grp.name]: !prev[grp.name] }))
                  }
                  className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10px] font-semibold uppercase tracking-wider text-zinc-300 transition-[color] duration-150 ease-out hover:text-white"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden="true" />
                  )}
                  <span className="truncate">{grp.name}</span>
                  <span className="ml-1 shrink-0 font-normal text-zinc-500 tabular-nums">
                    {grpVisCount}/{grp.items.length}
                  </span>
                </button>
                <button
                  type="button"
                  title={allVis ? `Hide all in ${grp.name}` : `Show all in ${grp.name}`}
                  aria-label={allVis ? `Hide all in ${grp.name}` : `Show all in ${grp.name}`}
                  onClick={() => setActorPartsVisibility(actor.id, grpIds, !allVis)}
                  className="rounded p-0.5 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                >
                  {allVis ? (
                    <Eye className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3 w-3 text-zinc-500" aria-hidden="true" />
                  )}
                </button>
              </div>

              {!isCollapsed && (
                <div className="divide-y divide-white/[0.04] px-0.5 py-0.5">
                  {grp.items.map((part) => {
                    const isPartSelected = selectedPartId === part.id;
                    return (
                      <div
                        key={part.id}
                        onMouseEnter={() => emitHighlight(actor.id, part.id)}
                        onMouseLeave={() => emitHighlight(actor.id, null)}
                        className={`group flex items-center gap-1 rounded-lg px-1 py-1 transition-[background-color] duration-150 ease-out ${
                          isPartSelected
                            ? "bg-sky-500/15 ring-1 ring-sky-400/35"
                            : "hover:bg-white/[0.06]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onSelectPart ? onSelectPart(part.id) : toggleActorPart(actor.id, part.id)
                          }
                          className="flex min-w-0 flex-1 flex-col text-left"
                        >
                          <span
                            className={`truncate text-[11px] ${
                              part.visible ? "text-zinc-200" : "text-zinc-500 line-through"
                            }`}
                          >
                            {part.label}
                          </span>
                          {(part.shaderKind || part.triangles) && (
                            <span className="truncate text-[9px] text-zinc-500 tabular-nums">
                              {part.shaderKind ?? "Mesh"}
                              {part.triangles
                                ? ` · ${(part.triangles / 1000).toFixed(1)}k tris`
                                : ""}
                            </span>
                          )}
                        </button>
                      <button
                        type="button"
                        title="Solo mesh (click again to restore)"
                        aria-label={`Solo ${part.label} (click again to restore)`}
                        onClick={() => soloActorPart(actor.id, part.id)}
                        className="rounded border border-white/10 px-1 py-0.5 text-[9px] font-semibold text-zinc-400 opacity-60 transition-[opacity,background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:border-sky-400/50 hover:bg-sky-500/20 hover:text-sky-200 group-hover:opacity-100"
                      >
                        S
                      </button>
                      <button
                        type="button"
                        title={part.visible ? "Hide mesh" : "Show mesh"}
                        aria-label={part.visible ? `Hide ${part.label}` : `Show ${part.label}`}
                        onClick={() => toggleActorPart(actor.id, part.id)}
                        className="rounded p-1 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                      >
                        {part.visible ? (
                          <Eye className="h-3 w-3 text-zinc-300" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3 w-3 text-zinc-500" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {groups.length === 0 && (
          <div className="rounded-lg border border-white/10 bg-black/25 p-2 text-center text-[11px] text-zinc-500">
            No meshes match &quot;{search}&quot;.
          </div>
        )}
      </div>
    </div>
  );
});
