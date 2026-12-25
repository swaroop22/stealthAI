import React, { useState } from "react";
import { Apple, Layers, Monitor, Sparkles } from "lucide-react";
import { DownloadLinks, DownloadTabs } from "./download/DownloadTabs";
import { detectOs, useRelease, type DesktopOs } from "./download/useRelease";

interface DownloadViewProps {
  showToast: (text: string, type: "info" | "success" | "error") => void;
  onSwitchToHUD?: () => void;
}

export const DownloadView: React.FC<DownloadViewProps> = ({ showToast, onSwitchToHUD }) => {
  const release = useRelease();
  const [detectedOs] = useState(detectOs);
  const [activeOs, setActiveOs] = useState<DesktopOs>(detectedOs === "win" ? "win" : "mac");

  return (
    <div className="download-view-container">
      <div className="download-hero-banner">
        <div className="hero-badge-pill">
          <Sparkles size={14} className="text-emerald" />
          <span>StealthAI Desktop App{release.status === "ready" ? ` • ${release.version}` : ""}</span>
        </div>
        <h1 className="hero-main-title">
          Download StealthAI for <span className="gradient-text">macOS & Windows</span>
        </h1>
        <p className="hero-description">
          On-device speech recognition on macOS, a floating HUD, and audio recordings saved to your computer.
        </p>
        <div className="hero-os-selector-row">
          <div className="hero-os-toggle-group">
            {(["mac", "win"] as const).map((os) => (
              <button key={os} className={`hero-os-pill ${activeOs === os ? "active" : ""}`} onClick={() => setActiveOs(os)}>
                {os === "mac" ? <Apple size={18} /> : <Monitor size={18} />}
                <span>{os === "mac" ? "macOS" : "Windows 10 / 11"}</span>
                {detectedOs === os && <span className="os-detected-badge">Detected</span>}
              </button>
            ))}
          </div>
          {onSwitchToHUD && (
            <button className="btn-launch-web-hud" onClick={onSwitchToHUD} title="Try in-browser Floating HUD now">
              <Layers size={15} />
              <span>Launch In-Browser HUD</span>
            </button>
          )}
        </div>
      </div>

      <DownloadTabs release={release} activeOs={activeOs} showToast={showToast} />

      <div className="download-view-footer">
        <DownloadLinks showToast={showToast} />
      </div>
    </div>
  );
};
