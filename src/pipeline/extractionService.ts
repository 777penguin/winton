import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  CatalogHero,
  ExtractionProgressEvent,
  ExtractionRequest,
  ExtractionSession,
  FortniteCatalogOutfit,
  FortniteExtractRequest,
  FortniteStatus,
  LocalLibraryManifest,
  SingleUnlockRequest,
} from "../types";

const PREVIEW_HEROES: CatalogHero[] = [
  {
    id: "juno",
    name: "Juno",
    role: "support",
    weaponCount: 1,
    victoryPoseCount: 11,
    emoteCount: 21,
    extractedSkins: 30,
    status: "ready",
    estimatedMbPerSkin: 58,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: true },
      { id: "heart-of-hope", name: "Heart of Hope", category: "Mythic", rarity: "Mythic", isMythic: true, extracted: true },
      { id: "trouble-student", name: "Trouble Student", category: "Shop", rarity: "Legendary", isMythic: false, extracted: true },
      { id: "spacebun", name: "Spacebun", category: "Shop", rarity: "Legendary", isMythic: false, extracted: true },
      { id: "celestial", name: "Celestial", category: "Shop", rarity: "Legendary", isMythic: false, extracted: true },
      { id: "cozy", name: "Cozy", category: "Shop", rarity: "Legendary", isMythic: false, extracted: true },
      { id: "sakura", name: "Sakura", category: "Shop", rarity: "Legendary", isMythic: false, extracted: true },
      { id: "tech-witch", name: "Tech Witch", category: "Shop", rarity: "Legendary", isMythic: false, extracted: true },
    ],
  },
  {
    id: "winston",
    name: "Winston",
    role: "tank",
    weaponCount: 1,
    victoryPoseCount: 12,
    emoteCount: 18,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 72,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "yeti", name: "Yeti", category: "Winter Wonderland", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "specimen-28", name: "Specimen 28", category: "Archives", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "gargoyle", name: "Gargoyle", category: "Halloween", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "flying-ace", name: "Flying Ace", category: "Overwatch League", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "d-va",
    name: "D.Va",
    role: "tank",
    weaponCount: 2,
    victoryPoseCount: 14,
    emoteCount: 22,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 84,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "academy", name: "Academy", category: "Anniversary", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "heist", name: "Heist", category: "Shop", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "black-cat", name: "Black Cat", category: "Hero Gallery", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "kiriko",
    name: "Kiriko",
    role: "support",
    weaponCount: 2,
    victoryPoseCount: 13,
    emoteCount: 19,
    extractedSkins: 2,
    status: "partial",
    estimatedMbPerSkin: 64,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: true },
      { id: "amaterasu", name: "Amaterasu", category: "Mythic", rarity: "Mythic", isMythic: true, extracted: true },
      { id: "matsuri", name: "Matsuri", category: "Battle Pass", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "tatsumaki", name: "Tatsumaki", category: "Collaboration", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "timekeeper", name: "Timekeeper", category: "Shop", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "mercy",
    name: "Mercy",
    role: "support",
    weaponCount: 2,
    victoryPoseCount: 15,
    emoteCount: 24,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 66,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "vengeance", name: "Vengeance", category: "Mythic", rarity: "Mythic", isMythic: true, extracted: false },
      { id: "pink", name: "Pink", category: "Charity", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "atlantic-all-stars", name: "2019 Atlantic All-Stars", category: "Esports", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "freja",
    name: "Freja",
    role: "damage",
    weaponCount: 1,
    victoryPoseCount: 8,
    emoteCount: 12,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 62,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "bounty-hunter", name: "Bounty Hunter", category: "Shop", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "widowmaker",
    name: "Widowmaker",
    role: "damage",
    weaponCount: 1,
    victoryPoseCount: 15,
    emoteCount: 20,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 64,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "spellbinder", name: "Spellbinder", category: "Mythic", rarity: "Mythic", isMythic: true, extracted: false },
      { id: "cote-dazur", name: "Côte d'Azur", category: "Summer Games", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "ange-de-la-mort", name: "Ange de la Mort", category: "Esports", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "ashe",
    name: "Ashe",
    role: "damage",
    weaponCount: 2,
    victoryPoseCount: 12,
    emoteCount: 17,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 74,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "calamity-empress", name: "Calamity Empress", category: "Mythic", rarity: "Mythic", isMythic: true, extracted: false },
      { id: "socialite", name: "Socialite", category: "Archives", rarity: "Legendary", isMythic: false, extracted: false },
      { id: "poolside", name: "Poolside", category: "Summer Games", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
  {
    id: "domina",
    name: "Domina",
    role: "tank",
    weaponCount: 1,
    victoryPoseCount: 6,
    emoteCount: 10,
    extractedSkins: 0,
    status: "not_extracted",
    estimatedMbPerSkin: 65,
    skins: [
      { id: "overwatch", name: "Overwatch", category: "Default", rarity: "Common", isMythic: false, extracted: false },
      { id: "bunny-business", name: "Bunny Business", category: "Season 2", rarity: "Legendary", isMythic: false, extracted: false },
    ],
  },
];

let previewCancel = false;
let activeUnlisten: UnlistenFn | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function startPreviewExtraction(
  runId: string,
  request: ExtractionRequest,
  onProgress: (ev: ExtractionProgressEvent) => void
) {
  const total = request.heroes.length;
  void (async () => {
    for (let i = 0; i < total; i++) {
      const target = request.heroes[i];
      const stages: Array<{
        stage: ExtractionProgressEvent["stage"];
        offset: number;
        label: string;
        log: string;
        delay: number;
      }> = [
        {
          stage: "extracting",
          offset: 0.25,
          label: `Extracting ${target.heroName} skins & skeletons via DataTool...`,
          log: `[DataTool] extract-unlocks ${target.heroName}|Skin=*`,
          delay: 650,
        },
        {
          stage: "cleaning",
          offset: 0.7,
          label: `Deduplicating textures & trimming audio for ${target.heroName}...`,
          log: `[Winton] Trimmed unused .ogg audio & verified .owmdl/.owmat links`,
          delay: 450,
        },
        {
          stage: "indexing",
          offset: 0.92,
          label: `Indexing ${target.heroName} native buffers...`,
          log: `[Winton] Indexed ${target.heroName} ready for WebGPU studio`,
          delay: 350,
        },
      ];

      for (const s of stages) {
        if (previewCancel) {
          onProgress({
            runId,
            heroId: target.heroId,
            heroName: target.heroName,
            stage: "cancelled",
            heroIndex: i,
            totalHeroes: total,
            heroPercent: 0,
            overallPercent: (i / total) * 100,
            completedSteps: i * 3,
            totalSteps: total * 3,
            statusLabel: "Extraction cancelled.",
            etaSeconds: null,
            logLine: "Queue cancelled by user.",
            finished: true,
            error: null,
          });
          return;
        }
        onProgress({
          runId,
          heroId: target.heroId,
          heroName: target.heroName,
          stage: s.stage,
          heroIndex: i,
          totalHeroes: total,
          heroPercent: s.offset * 100,
          overallPercent: ((i + s.offset) / total) * 100,
          completedSteps: i * 3 + Math.round(s.offset * 3),
          totalSteps: total * 3,
          statusLabel: s.label,
          etaSeconds: Math.max(1, (total - i) * 2),
          logLine: s.log,
          finished: false,
          error: null,
        });
        await new Promise((r) => setTimeout(r, s.delay));
      }

      onProgress({
        runId,
        heroId: target.heroId,
        heroName: target.heroName,
        stage: "ready",
        heroIndex: i,
        totalHeroes: total,
        heroPercent: 100,
        overallPercent: ((i + 1) / total) * 100,
        completedSteps: (i + 1) * 3,
        totalSteps: total * 3,
        statusLabel:
          i + 1 === total ? "All selected heroes extracted and ready." : `${target.heroName} ready!`,
        etaSeconds: total - (i + 1),
        logLine: `Completed ${target.heroName}`,
        finished: i + 1 === total,
        error: null,
      });
    }
  })();
}

export async function discoverCatalog(
  overwatchPath: string,
  datatoolPath: string,
  libraryPath: string
): Promise<CatalogHero[]> {
  if (isTauriRuntime()) {
    return invoke<CatalogHero[]>("discover_catalog", { overwatchPath, datatoolPath, libraryPath });
  }
  await new Promise((r) => setTimeout(r, 350));
  return PREVIEW_HEROES;
}

export async function scanLocalLibrary(libraryPath: string): Promise<LocalLibraryManifest> {
  if (isTauriRuntime()) {
    return invoke<LocalLibraryManifest>("scan_local_library", { libraryPath });
  }
  return {
    libraryPath,
    heroes: [],
  };
}

export async function extractSingleUnlock(req: SingleUnlockRequest): Promise<LocalLibraryManifest> {
  if (isTauriRuntime()) {
    return invoke<LocalLibraryManifest>("extract_single_unlock", { req });
  }
  throw new Error("On-demand DataTool extraction requires the Winton desktop app.");
}

export async function runExtractionQueue(
  request: ExtractionRequest,
  onProgress: (ev: ExtractionProgressEvent) => void
): Promise<ExtractionSession> {
  if (isTauriRuntime()) {
    if (activeUnlisten) {
      activeUnlisten();
      activeUnlisten = null;
    }
    activeUnlisten = await listen<ExtractionProgressEvent>("winton://extract-progress", (e) => {
      onProgress(e.payload);
      if (e.payload.finished && activeUnlisten) {
        activeUnlisten();
        activeUnlisten = null;
      }
    });
    try {
      const runId = await invoke<string>("start_extraction_queue", { request });
      return {
        runId,
        cancel: async () => {
          await invoke("cancel_extraction");
        },
      };
    } catch (err) {
      if (activeUnlisten) {
        activeUnlisten();
        activeUnlisten = null;
      }
      throw err;
    }
  }

  previewCancel = false;
  const runId = `preview-${Date.now()}`;
  startPreviewExtraction(runId, request, onProgress);
  return {
    runId,
    cancel: async () => {
      previewCancel = true;
    },
  };
}

const PREVIEW_FORTNITE_OUTFITS: FortniteCatalogOutfit[] = [
  {
    id: "CID_397_Athena_Commando_F_TreasureHunterFashion",
    name: "Aura",
    description: "Get the goods in style.",
    rarity: "Uncommon",
    setName: "Treasure Hunter",
    iconUrl: null,
    styles: [
      { id: "style_default", name: "Default", channel: "Material", tag: "Mat1" },
      { id: "style_winter", name: "Winter Hunter", channel: "Material", tag: "Mat2" },
      { id: "style_mint", name: "Mint", channel: "Material", tag: "Mat3" },
    ],
    extracted: false,
    manifestPath: null,
  },
  {
    id: "CID_349_Athena_Commando_M_Banana",
    name: "Peely",
    description: "Go bananas.",
    rarity: "Epic",
    setName: "Banana Bunch",
    iconUrl: null,
    styles: [],
    extracted: false,
    manifestPath: null,
  },
  {
    id: "CID_A_406_Athena_Commando_F_Hope",
    name: "Hope",
    description: "The Underground's heart and soul.",
    rarity: "Epic",
    setName: "Underground",
    iconUrl: null,
    styles: [
      { id: "style_default", name: "Default", channel: "Material", tag: "Mat1" },
      { id: "style_blue", name: "Courageous Blue", channel: "Material", tag: "Mat2" },
    ],
    extracted: false,
    manifestPath: null,
  },
];

export async function detectFortniteStatus(
  fortnitePath: string | null,
  ueCliPath: string | null,
  usmapPath: string | null,
  fortniteEnabled: boolean,
  syncMetadata = false
): Promise<FortniteStatus> {
  if (isTauriRuntime()) {
    return invoke<FortniteStatus>(
      syncMetadata ? "sync_fortnite_metadata" : "detect_fortnite_status",
      { fortnitePath, ueCliPath, usmapPath, fortniteEnabled }
    );
  }
  const hasFn = Boolean(fortnitePath?.trim());
  const hasCli = Boolean(ueCliPath?.trim());
  const resolvedUsmap =
    usmapPath?.trim() ||
    (syncMetadata ? "C:\\Users\\Penguin\\AppData\\Local\\Winton\\fortnite.usmap" : null);
  return {
    found: hasFn,
    path: hasFn ? fortnitePath : null,
    paksPath: hasFn ? `${fortnitePath}\\FortniteGame\\Content\\Paks` : null,
    buildInfo: hasFn ? "++Fortnite+Release-34.00 (Browser Preview)" : null,
    gameRunning: false,
    cliFound: hasCli,
    cliPath: hasCli ? ueCliPath : null,
    usmapFound: Boolean(resolvedUsmap),
    usmapPath: resolvedUsmap,
    aesReady: true,
    aesKeyCount: 1,
    enabled: fortniteEnabled,
    message: !fortniteEnabled
      ? "Fortnite integration is disabled."
      : hasFn && hasCli
        ? "Fortnite UE5 pipeline ready (Browser Preview)."
        : "Configure Fortnite folder and UE CLI path to extract outfits.",
  };
}

export async function discoverFortniteCatalog(
  libraryPath: string,
  forceRefresh = false
): Promise<FortniteCatalogOutfit[]> {
  if (isTauriRuntime()) {
    return invoke<FortniteCatalogOutfit[]>("discover_fortnite_catalog", {
      libraryPath,
      forceRefresh,
    });
  }
  await new Promise((r) => setTimeout(r, 200));
  return PREVIEW_FORTNITE_OUTFITS;
}

export async function extractFortniteOutfit(
  req: FortniteExtractRequest
): Promise<LocalLibraryManifest> {
  if (isTauriRuntime()) {
    return invoke<LocalLibraryManifest>("extract_fortnite_outfit", { req });
  }
  throw new Error("Fortnite outfit extraction requires the Winton desktop app.");
}
