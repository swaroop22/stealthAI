import React, { useState } from "react";
import { Apple, Laptop, Monitor, X } from "lucide-react";
import { DownloadLinks, DownloadTabs } from "./download/DownloadTabs";
import { detectOs, useRelease, type DesktopOs } from "./download/useRelease";

interface DownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (text: string, type: "info" | "success" | "error") => void;
}

// Mounted only while open, so the release is looked up only when needed
export const DownloadModal: React.FC<DownloadModalProps> = ({ isOpen, ...props }) =>
  isOpen ? <DownloadDialog {...props} /> : null;

const DownloadDialog: React.FC<Omit<DownloadModalProps, "isOpen">> = ({ onClose, showToast }) => {
  const release = useRelease();
  const [detectedOs] = useState(detectOs);
  const [activeOs, setActiveOs] = useState<DesktopOs>(detectedOs === "win" ? "win" : "mac");

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Download StealthAI Desktop">
      <div className="modal-card download-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header download-modal-header">
          <div className="download-header-left">
            <div className="download-header-badge-icon">
              <Laptop size={22} className="text-emerald" />
            </div>
            <div>
              <div className="download-title-row">
                <h3 className="download-title">Download StealthAI Desktop</h3>
                {release.status === "ready" && <span className="download-version-pill">{release.version}</span>}
              </div>
              <p className="download-subtitle">On-device speech transcription on macOS and a floating HUD.</p>
            </div>
          </div>
          <button className="btn-close-modal" onClick={onClose} aria-label="Close download modal">
            <X size={18} />
          </button>
        </div>

        <div className="download-detection-bar">
          <div className="download-os-switch-group">
            {(["mac", "win"] as const).map((os) => (
              <button key={os} className={`download-os-pill ${activeOs === os ? "active" : ""}`} onClick={() => setActiveOs(os)}>
                {os === "mac" ? <Apple size={16} /> : <Monitor size={16} />}
                <span>{os === "mac" ? "macOS" : "Windows"}</span>
                {detectedOs === os && <span className="os-detected-dot" title="Detected OS" />}
              </button>
            ))}
          </div>
        </div>

        <DownloadTabs release={release} activeOs={activeOs} showToast={showToast} />

        <div className="modal-footer download-modal-footer">
          <DownloadLinks showToast={showToast} />
          <div className="footer-actions">
            <button className="btn-secondary-close" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
