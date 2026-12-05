import { useEffect } from "react";
import { ConversionQueueScreen } from "./library/ConversionQueueScreen";
import { HeroSelectorScreen } from "./library/HeroSelectorScreen";
import { FresnelGlassBg } from "./onboarding/FresnelGlassBg";
import { OnboardingScreen } from "./onboarding/OnboardingScreen";
import { SettingsPage } from "./settings/SettingsPage";
import { StudioContextMenu } from "./components/StudioContextMenu";
import { useWintonStore } from "./stores/useWintonStore";
import { StudioWorkspace } from "./studio/StudioWorkspace";

export function App() {
  const initialized = useWintonStore((s) => s.initialized);
  const screen = useWintonStore((s) => s.screen);
  const bootstrap = useWintonStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === "Enter") {
        if (e.repeat) return;
        e.preventDefault();
        void useWintonStore.getState().toggleFullscreen();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        const st = useWintonStore.getState();
        if (st.settingsOpen) st.closeSettings();
        else st.openSettings();
      }
    };
    const onFullscreenChange = () => {
      const isFs = Boolean(document.fullscreenElement);
      useWintonStore.setState((s) =>
        s.config.video.fullscreen === isFs
          ? s
          : {
              config: {
                ...s.config,
                video: { ...s.config.video, fullscreen: isFs },
              },
            }
      );
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#05060b] text-zinc-100">
      {initialized && screen !== "studio" && <FresnelGlassBg />}

      {initialized && screen === "onboarding" && <OnboardingScreen />}
      {initialized && screen === "library" && <HeroSelectorScreen />}
      {initialized && screen === "converting" && <ConversionQueueScreen />}
      {initialized && screen === "studio" && <StudioWorkspace />}

      <SettingsPage />
      <StudioContextMenu />
    </div>
  );
}

export default App;
