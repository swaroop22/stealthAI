import type { ComponentProps } from "react";
import { ArrowLeft, Layers } from "lucide-react";
import { AssistantPanel } from "./AssistantPanel";
import { Header } from "./Header";
import { ScreenVisionPanel } from "./ScreenVisionPanel";
import { TranscriptPanel } from "./TranscriptPanel";

interface StudioViewProps {
  header: ComponentProps<typeof Header>;
  transcript: ComponentProps<typeof TranscriptPanel>;
  screen: ComponentProps<typeof ScreenVisionPanel>;
  assistant: ComponentProps<typeof AssistantPanel>;
  onOpenSessionsList: () => void;
  onOpenHUD: () => void;
}

/** Full-page workspace: transcript and screen capture on the left, answers on the right. */
export function StudioView({ header, transcript, screen, assistant, onOpenSessionsList, onOpenHUD }: StudioViewProps) {
  return (
    <div className="app-layout">
      <div className="view-switch-banner">
        <button className="btn-overlay-mode" onClick={onOpenSessionsList} title="Return to Call Sessions Dashboard">
          <ArrowLeft size={15} />
          <span>← Return to Call Sessions List</span>
        </button>
        <button className="btn-overlay-mode" onClick={onOpenHUD} title="Return to Coding Assistant Floating HUD">
          <Layers size={15} />
          <span>Switch to Coding Assistant Floating HUD Mode</span>
        </button>
      </div>

      <Header {...header} />

      <main className="main-content">
        <div className="workspace-grid">
          <div className="workspace-column left-col">
            <TranscriptPanel {...transcript} />
            <ScreenVisionPanel {...screen} />
          </div>
          <div className="workspace-column right-col">
            <AssistantPanel {...assistant} />
          </div>
        </div>
      </main>
    </div>
  );
}
