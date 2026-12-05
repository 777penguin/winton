import { memo, useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react";
import {
  BookmarkPlus,
  Crosshair,
  Download,
  Eye,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { useWintonStore } from "../stores/useWintonStore";
import type { SavedPoseData } from "../types";
import type { PostureParams } from "../viewport/ikRig";
import { ClothSimPanel } from "./ClothSimPanel";
import { CollapsibleSection } from "./CollapsibleSection";

function ClipTimelineScrubber({
  hasPoseClip,
  onScrubbed,
  onSaveFrame,
}: {
  hasPoseClip: boolean;
  onScrubbed: () => void;
  onSaveFrame: () => void;
}) {
  const clipTime = useWintonStore((s) => s.clipTime);
  const clipDuration = useWintonStore((s) => s.clipDuration);

  if (!hasPoseClip || clipDuration <= 0.05) {
    return null;
  }

  return (
    <CollapsibleSection
      title="Timeline Scrubber"
      badge={`${clipTime.toFixed(2)}s / ${clipDuration.toFixed(2)}s`}
      defaultOpen={false}
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-end text-[10px] tabular-nums text-zinc-400">
          Frame {Math.round(clipTime * 30)}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title="Step Back 1 Frame"
            aria-label="Step Back 1 Frame"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent("winton:pose-scrub", {
                  detail: { time: Math.max(0, clipTime - 1 / 30) },
                })
              );
              onScrubbed();
            }}
            className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
          >
            -1f
          </button>
          <input
            type="range"
            min={0}
            max={clipDuration}
            step={0.01}
            value={Math.min(clipTime, clipDuration)}
            onChange={(e) => {
              window.dispatchEvent(
                new CustomEvent("winton:pose-scrub", {
                  detail: { time: Number(e.target.value) },
                })
              );
              onScrubbed();
            }}
            className="min-w-0 flex-1 accent-sky-400"
          />
          <button
            type="button"
            title="Step Forward 1 Frame"
            aria-label="Step Forward 1 Frame"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent("winton:pose-scrub", {
                  detail: { time: Math.min(clipDuration, clipTime + 1 / 30) },
                })
              );
              onScrubbed();
            }}
            className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
          >
            +1f
          </button>
        </div>
        <div className="flex items-center justify-end text-[10px] text-zinc-500">
          <button
            type="button"
            onClick={onSaveFrame}
            className="text-sky-300 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:underline"
          >
            Save Frame
          </button>
        </div>
      </div>
    </CollapsibleSection>
  );
}

/** Posing, IK/FK rig controls, saved pose library, clip playback, and cloth simulation drawer. */
export const StudioPosingPanel = memo(function StudioPosingPanel() {
  const localLibrary = useWintonStore((s) => s.localLibrary);
  const assetServerUrl = useWintonStore((s) => s.assetServerUrl);
  const libraryPath = useWintonStore((s) => s.config.libraryPath);
  const actors = useWintonStore((s) => s.actors);
  const activeActorId = useWintonStore((s) => s.activeActorId);
  const poseMode = useWintonStore((s) => s.poseMode);
  const eyeFollowCamera = useWintonStore((s) => s.eyeFollowCamera);
  const rigDensity = useWintonStore((s) => s.rigDensity);
  const showRigOverlay = useWintonStore((s) => s.showRigOverlay);
  const pinFeet = useWintonStore((s) => s.pinFeet);
  const pinHands = useWintonStore((s) => s.pinHands);
  const selectedRigHandleId = useWintonStore((s) => s.selectedRigHandleId);
  const selectedBoneName = useWintonStore((s) => s.selectedBoneName);
  const actorRigHandles = useWintonStore((s) => s.actorRigHandles);
  const actorBoneList = useWintonStore((s) => s.actorBoneList);
  const posingTab = useWintonStore((s) => s.posingTab);
  const savedPoses = useWintonStore((s) => s.savedPoses);
  const streamingUnlockKey = useWintonStore((s) => s.streamingUnlockKey);

  const setPoseMode = useWintonStore((s) => s.setPoseMode);
  const setEyeFollowCamera = useWintonStore((s) => s.setEyeFollowCamera);
  const setRigDensity = useWintonStore((s) => s.setRigDensity);
  const setShowRigOverlay = useWintonStore((s) => s.setShowRigOverlay);
  const setPinFeet = useWintonStore((s) => s.setPinFeet);
  const setPinHands = useWintonStore((s) => s.setPinHands);
  const setSelectedRigHandle = useWintonStore((s) => s.setSelectedRigHandle);
  const setPosingTab = useWintonStore((s) => s.setPosingTab);
  const refreshSavedPoses = useWintonStore((s) => s.refreshSavedPoses);
  const savePoseToLibrary = useWintonStore((s) => s.savePoseToLibrary);
  const loadPoseFromLibrary = useWintonStore((s) => s.loadPoseFromLibrary);
  const deletePoseFromLibrary = useWintonStore((s) => s.deletePoseFromLibrary);
  const setActorPose = useWintonStore((s) => s.setActorPose);
  const toggleActorPosePlay = useWintonStore((s) => s.toggleActorPosePlay);
  const streamSingleUnlock = useWintonStore((s) => s.streamSingleUnlock);

  const [boneSearch, setBoneSearch] = useState("");
  const [poseSaveName, setPoseSaveName] = useState("");
  const [poseSaveMsg, setPoseSaveMsg] = useState<string | null>(null);
  const [posture, setPosture] = useState<PostureParams>({
    leanPitch: 0,
    leanRoll: 0,
    twistYaw: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
  });
  const importPoseInputRef = useRef<HTMLInputElement | null>(null);

  const resetPostureState = () =>
    setPosture({
      leanPitch: 0,
      leanRoll: 0,
      twistYaw: 0,
      headPitch: 0,
      headYaw: 0,
      headRoll: 0,
    });

  useEffect(() => {
    void refreshSavedPoses();
  }, [assetServerUrl, libraryPath, refreshSavedPoses]);

  useEffect(() => {
    const onUiReset = () => resetPostureState();
    window.addEventListener("winton:rig-posture-ui-reset", onUiReset);
    return () => window.removeEventListener("winton:rig-posture-ui-reset", onUiReset);
  }, []);

  useEffect(() => {
    resetPostureState();
  }, [activeActorId]);

  const activeActor = actors.find((a) => a.id === activeActorId) ?? actors[0];
  if (!activeActor) {
    return null;
  }

  const activeHeroEntry = localLibrary?.heroes.find(
    (h) => h.name.toLowerCase() === activeActor.heroName.toLowerCase()
  );
  const poses = activeHeroEntry?.poses ?? [];
  const allHandles = actorRigHandles[activeActor.id] ?? [];
  const visibleHandles = allHandles.filter(
    (h) => rigDensity === "full" || h.tier === "essential"
  );
  const torsoHeadHandles = visibleHandles.filter(
    (h) =>
      h.id === "pelvis" ||
      h.id === "chest" ||
      h.id === "head" ||
      h.id === "waist" ||
      h.id === "mid_spine" ||
      h.id === "neck"
  );
  const armHandles = visibleHandles.filter(
    (h) =>
      h.id.includes("hand") ||
      h.id.includes("elbow") ||
      h.id.includes("shoulder") ||
      h.id.includes("weapon")
  );
  const legHandles = visibleHandles.filter(
    (h) => h.id.includes("foot") || h.id.includes("knee") || h.id.includes("toe")
  );
  const allBones = actorBoneList[activeActor.id] ?? [];
  const filteredBones = boneSearch.trim()
    ? allBones.filter((b) =>
        b.name.toLowerCase().includes(boneSearch.trim().toLowerCase())
      )
    : allBones.filter((b) => b.group !== "extras").slice(0, 60);

  const handlePostureChange = (key: keyof PostureParams, val: number) => {
    const next = { ...posture, [key]: val };
    setPosture(next);
    window.dispatchEvent(new CustomEvent("winton:rig-posture-apply", { detail: next }));
  };

  const handleSavePose = () => {
    const name = poseSaveName.trim() || `${activeActor.heroName} Pose`;
    window.dispatchEvent(new CustomEvent("winton:rig-save-pose", { detail: { name } }));
    setPoseSaveName("");
    setPoseSaveMsg(`Saved "${name}"`);
    window.setTimeout(() => setPoseSaveMsg(null), 2600);
  };

  const handleExportPoseJson = async (poseId: string) => {
    const data = await loadPoseFromLibrary(poseId);
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "pose"}.wintonpose.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleImportPoseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SavedPoseData;
      if (!parsed || typeof parsed.bones !== "object") {
        setPoseSaveMsg("Invalid pose JSON file.");
        return;
      }
      const imported: SavedPoseData = {
        ...parsed,
        id: `${parsed.id || "imported"}-${Date.now().toString(36)}`,
        name: parsed.name || file.name.replace(/\.json$/i, ""),
        createdAt: new Date().toISOString(),
        boneCount: Object.keys(parsed.bones).length,
      };
      await savePoseToLibrary(imported);
      window.dispatchEvent(new CustomEvent("winton:rig-load-pose", { detail: imported }));
      setPoseSaveMsg(`Imported & applied "${imported.name}"`);
    } catch {
      setPoseSaveMsg("Could not parse pose JSON.");
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5 text-[11px]">
        <span className="shrink-0 text-zinc-400">Posing</span>
        <span className="truncate font-medium text-sky-200">
          {activeActor.heroName} · {activeActor.skinName}
          {activeActor.variantLabel ? ` (${activeActor.variantLabel})` : ""}
        </span>
      </div>

      {/* Pinned Top Eye-Tracking Toggle */}
      <button
        type="button"
        role="switch"
        aria-checked={eyeFollowCamera}
        onClick={() => setEyeFollowCamera(!eyeFollowCamera)}
        className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
          eyeFollowCamera
            ? "border-sky-400/50 bg-sky-500/15 text-sky-100"
            : "border-white/10 bg-black/35 text-zinc-200 hover:border-white/20"
        }`}
      >
        <span className="flex items-center gap-1.5">
          <Eye
            className={`h-3.5 w-3.5 ${eyeFollowCamera ? "text-sky-300" : "text-zinc-400"}`}
            aria-hidden="true"
          />
          <span>Eyes Follow Camera</span>
        </span>
        <span
          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150 ${
            eyeFollowCamera ? "bg-sky-500/80" : "bg-white/15"
          }`}
        >
          <span
            className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform duration-150 ${
              eyeFollowCamera ? "translate-x-3.5" : "translate-x-0.5"
            }`}
          />
        </span>
      </button>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-black/35 p-1 text-[11px]">
        {(
          [
            { id: "rig", label: "IK / Posture" },
            { id: "saved", label: `Saved (${savedPoses.length})` },
            { id: "ow2", label: "OW2 Clips" },
            { id: "cloth", label: "Cloth" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setPosingTab(t.id)}
            className={`rounded-lg py-1 font-medium tabular-nums transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
              posingTab === t.id
                ? "bg-white/15 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {posingTab === "rig" && (
        <div className="space-y-2.5">
          {/* Top Mode & Undo/Reset Bar */}
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => setPoseMode(!poseMode)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                poseMode
                  ? "border-sky-400/50 bg-sky-400/20 text-white"
                  : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              {poseMode ? "Pose Rig Active (P)" : "Enable Pose Rig (P)"}
            </button>
            <button
              type="button"
              title="Quick Save Current Pose"
              aria-label="Quick Save Current Pose"
              onClick={() => setPosingTab("saved")}
              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-sky-300 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-sky-500/15"
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Undo Bone Move (Ctrl+Z)"
              aria-label="Undo Bone Move (Ctrl+Z)"
              onClick={() => {
                window.dispatchEvent(new CustomEvent("winton:rig-undo"));
                resetPostureState();
              }}
              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Reset Bone Tweaks"
              aria-label="Reset Bone Tweaks"
              onClick={() => {
                window.dispatchEvent(new CustomEvent("winton:rig-reset"));
                resetPostureState();
              }}
              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-300 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Density + Pinning Row */}
          <CollapsibleSection
            title="Handle Detail & Pinning"
            badge={rigDensity === "essential" ? "Essential" : "Full Rig"}
            defaultOpen={false}
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">Handle Detail</span>
              <div className="flex rounded-xl border border-white/10 bg-black/40 p-1 text-[10px]">
                {(["essential", "full"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setRigDensity(tier)}
                    className={`rounded-lg px-2 py-0.5 capitalize transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      rigDensity === tier
                        ? "bg-white/15 font-medium text-white"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {tier === "essential" ? "Essential" : "Full Rig"}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pinFeet}
                  onChange={(e) => setPinFeet(e.target.checked)}
                />
                <span>Pin Feet</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pinHands}
                  onChange={(e) => setPinHands(e.target.checked)}
                />
                <span>Pin Hands</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showRigOverlay}
                  onChange={(e) => setShowRigOverlay(e.target.checked)}
                />
                <span>Show Dots</span>
              </label>
            </div>
          </CollapsibleSection>

          {/* Smooth Distributed Torso & Head Posture Sliders */}
          <CollapsibleSection
            title="Smooth Spine & Head"
            defaultOpen={false}
            headerRight={
              <button
                type="button"
                onClick={() => {
                  const zero: PostureParams = {
                    leanPitch: 0,
                    leanRoll: 0,
                    twistYaw: 0,
                    headPitch: 0,
                    headYaw: 0,
                    headRoll: 0,
                  };
                  setPosture(zero);
                  window.dispatchEvent(
                    new CustomEvent("winton:rig-posture-apply", { detail: zero })
                  );
                }}
                className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
              >
                Zero Sliders
              </button>
            }
          >
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 text-[10px]">
              {(
                [
                  { key: "leanPitch", label: "Torso Lean", min: -42, max: 48 },
                  { key: "leanRoll", label: "Side Tilt", min: -35, max: 35 },
                  { key: "twistYaw", label: "Torso Twist", min: -55, max: 55 },
                  { key: "headPitch", label: "Head Pitch", min: -40, max: 40 },
                  { key: "headYaw", label: "Head Turn", min: -65, max: 65 },
                  { key: "headRoll", label: "Head Tilt", min: -35, max: 35 },
                ] as Array<{ key: keyof PostureParams; label: string; min: number; max: number }>
              ).map((s) => (
                <label key={s.key} className="block space-y-0.5">
                  <div className="flex justify-between text-zinc-300">
                    <span>{s.label}</span>
                    <span className="tabular-nums text-zinc-500">{posture[s.key]}°</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={1}
                    value={posture[s.key]}
                    onPointerDown={() =>
                      window.dispatchEvent(new CustomEvent("winton:rig-posture-start"))
                    }
                    onChange={(e) => handlePostureChange(s.key, Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </label>
              ))}
            </div>
          </CollapsibleSection>

          {/* Quick Joint Groups */}
          {visibleHandles.length > 0 && (
            <CollapsibleSection
              title="Quick Joint Handles"
              badge={visibleHandles.length}
              defaultOpen={false}
              bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
            >
              {[
                { title: "Core", list: torsoHeadHandles },
                { title: "Arms", list: armHandles },
                { title: "Legs", list: legHandles },
              ].map(
                (grp) =>
                  grp.list.length > 0 && (
                    <div key={grp.title} className="flex flex-wrap items-center gap-1">
                      <span className="w-9 shrink-0 text-[9px] font-semibold uppercase text-zinc-500">
                        {grp.title}
                      </span>
                      {grp.list.map((h) => {
                        const isSel = selectedRigHandleId === h.id;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => {
                              if (!poseMode) setPoseMode(true);
                              setSelectedRigHandle(h.id, h.boneName);
                            }}
                            className={`rounded border px-1.5 py-0.5 text-[10px] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                              isSel
                                ? "border-white/40 bg-white/20 font-medium text-white"
                                : "border-white/10 bg-black/35 text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {h.label.replace(/ \(Rotate\)| \(Root\)| \(Torso Bend\)| \(Look Aim\)/g, "")}
                          </button>
                        );
                      })}
                    </div>
                  )
              )}
            </CollapsibleSection>
          )}

          {/* Searchable FK Bones */}
          {allBones.length > 0 && (
            <CollapsibleSection
              title="All Skeleton Bones (FK)"
              badge={allBones.length}
              defaultOpen={false}
              bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
            >
              <input
                type="text"
                value={boneSearch}
                onChange={(e) => setBoneSearch(e.target.value)}
                placeholder="Filter bones (Jaw, Eyeball, Clavicle...)"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-[11px] text-white outline-none focus:border-white/30"
              />
              <div className="space-y-0.5">
                {filteredBones.map((b) => {
                  const matchingHandle = allHandles.find((h) => h.boneName === b.name);
                  const isSel = selectedBoneName === b.name;
                  return (
                    <button
                      key={b.name}
                      type="button"
                      onClick={() => {
                        if (!poseMode) setPoseMode(true);
                        setSelectedRigHandle(matchingHandle?.id ?? null, b.name);
                      }}
                      className={`flex w-full items-center justify-between rounded px-2 py-0.5 text-left text-[10px] transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                        isSel
                          ? "bg-white/15 font-medium text-white"
                          : "text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      <span className="truncate font-mono">{b.name}</span>
                      <span className="ml-2 shrink-0 uppercase text-zinc-500">
                        {b.group}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CollapsibleSection>
          )}
        </div>
      )}

      {posingTab === "saved" && (
        <div className="space-y-2.5">
          <CollapsibleSection
            title="Save Custom Pose"
            badge={activeActor.heroName}
            defaultOpen={false}
            bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
          >
            <div className="flex gap-1.5">
              <input
                type="text"
                value={poseSaveName}
                onChange={(e) => setPoseSaveName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSavePose();
                }}
                placeholder={`${activeActor.heroName} Pose...`}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/45 px-2.5 py-1 text-xs text-white outline-none focus:border-white/30"
              />
              <Button
                size="sm"
                variant="primary"
                onPress={handleSavePose}
                className="transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
              >
                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Save
              </Button>
            </div>
            <div className="flex items-center justify-end pt-0.5 text-[10px] text-zinc-400">
              <button
                type="button"
                onClick={() => importPoseInputRef.current?.click()}
                className="flex items-center gap-1 text-sky-300 transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:underline"
              >
                <Upload className="h-3 w-3" aria-hidden="true" />
                Import JSON
              </button>
              <input
                ref={importPoseInputRef}
                type="file"
                accept=".json"
                onChange={handleImportPoseFile}
                className="hidden"
              />
            </div>
            {poseSaveMsg && (
              <div className="rounded-lg bg-sky-500/15 px-2 py-1 text-[10px] text-sky-200">
                {poseSaveMsg}
              </div>
            )}
          </CollapsibleSection>

          <CollapsibleSection
            title="Saved Poses Library"
            badge={savedPoses.length}
            defaultOpen={true}
            bodyClassName="space-y-1.5 border-t border-white/10 px-2.5 pb-2.5 pt-2"
          >
            {savedPoses.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-black/25 p-3 text-center text-[11px] text-zinc-400 text-pretty">
                No saved custom poses yet. Pose any character with the IK Rig and click Save above.
              </div>
            ) : (
              savedPoses.map((sp) => (
                <div
                  key={sp.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-white">{sp.name}</div>
                    <div className="text-[10px] tabular-nums text-zinc-500">
                      {sp.heroName} · {sp.boneCount} bones
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void loadPoseFromLibrary(sp.id).then((data) => {
                          if (!data) return;
                          if (!poseMode) setPoseMode(true);
                          window.dispatchEvent(
                            new CustomEvent("winton:rig-load-pose", { detail: data })
                          );
                          resetPostureState();
                          setPoseSaveMsg(`Applied "${sp.name}"`);
                        })
                      }
                      className="rounded-md bg-white/10 px-2 py-1 text-[10px] font-medium text-white transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/20"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      title="Export Pose JSON"
                      aria-label={`Export ${sp.name} Pose JSON`}
                      onClick={() => void handleExportPoseJson(sp.id)}
                      className="rounded p-1 text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-white/10 hover:text-white"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      title="Delete Pose"
                      aria-label={`Delete ${sp.name}`}
                      onClick={() => void deletePoseFromLibrary(sp.id)}
                      className="rounded p-1 text-zinc-500 transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </CollapsibleSection>
        </div>
      )}

      {posingTab === "ow2" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-300">
              Clip: <span className="text-white">{activeActor.poseName}</span>
            </span>
            {!poses.some((p) => p.kind === "highlight_intro") && (
              <button
                type="button"
                disabled={Boolean(streamingUnlockKey)}
                onClick={() =>
                  void streamSingleUnlock(activeActor.heroName, "HighlightIntro", "*")
                }
                className="flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-200 transition-[background-color,transform] duration-150 ease-out active:scale-[0.96] hover:bg-amber-500/20 disabled:opacity-50 disabled:active:scale-100"
              >
                {streamingUnlockKey?.includes("HighlightIntro") ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3 w-3" aria-hidden="true" />
                )}
                + Intros
              </button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onPress={() => toggleActorPosePlay(activeActor.id)}
              className="transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96]"
            >
              <span className="winton-icon-swap h-3 w-3" aria-hidden="true">
                <Pause className="h-3 w-3" data-active={activeActor.posePlaying} />
                <Play
                  className="h-3 w-3 translate-x-[0.5px]"
                  data-active={!activeActor.posePlaying}
                />
              </span>
              {activeActor.posePlaying ? "Pause" : "Play"}
            </Button>
          </div>

          {/* Timeline Frame Scrubber (for MVP Highlight Intros & Emotes) */}
          <ClipTimelineScrubber
            hasPoseClip={Boolean(activeActor.poseClipPath)}
            onScrubbed={resetPostureState}
            onSaveFrame={() => setPosingTab("saved")}
          />

          <CollapsibleSection
            title="Poses & Emotes"
            badge={poses.length + 1}
            defaultOpen={true}
            bodyClassName="space-y-1 border-t border-white/10 px-2.5 pb-2.5 pt-2"
          >
            <button
              type="button"
              onClick={() => {
                setActorPose(activeActor.id, "A-Pose", null);
                resetPostureState();
              }}
              className={`w-full rounded-xl border px-3 py-1.5 text-left text-xs transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                !activeActor.poseClipPath
                  ? "border-white/30 bg-white/15 font-medium text-white"
                  : "border-white/10 bg-black/25 text-zinc-300 hover:bg-white/10"
              }`}
            >
              A-Pose (Rest Skeleton)
            </button>

            <div className="space-y-1">
              {poses.map((pose) => {
                const active = activeActor.poseClipPath === pose.clipPath;
                return (
                  <button
                    key={pose.id}
                    type="button"
                    onClick={() => {
                      setActorPose(activeActor.id, pose.name, pose.clipPath, pose.poseDir ?? null);
                      resetPostureState();
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] ${
                      active
                        ? "bg-white/15 font-medium text-white"
                        : "text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    <span className="truncate">{pose.name}</span>
                    <span
                      className={`ml-2 shrink-0 text-[10px] ${
                        pose.kind === "highlight_intro"
                          ? "text-amber-300"
                          : "text-zinc-500"
                      }`}
                    >
                      {pose.kind === "highlight_intro"
                        ? "MVP Intro"
                        : pose.kind === "victory_pose"
                          ? "Pose"
                          : "Emote"}
                    </span>
                  </button>
                );
              })}
            </div>
          </CollapsibleSection>
        </div>
      )}

      {posingTab === "cloth" && <ClothSimPanel />}
    </div>
  );
});
