import { Apple, Check, ChevronRight, Copy, EyeOff, Mic, Monitor } from "lucide-react";
import type { DesktopOs } from "./useRelease";

interface InstallGuideProps {
  activeOs: DesktopOs;
  copiedItem: string | null;
  handleCopy: (text: string, label: string) => void;
}

export function InstallGuide({ activeOs, copiedItem, handleCopy }: InstallGuideProps) {
  return (
    <div className="instructions-container">
      {activeOs === "mac" ? (
        <div className="os-guide-block">
          <div className="guide-header-row">
            <Apple size={20} className="text-emerald" />
            <h4>macOS Installation & Stealth Setup Guide</h4>
          </div>

          <ol className="guide-steps-list">
            <li className="guide-step-item">
              <div className="step-badge">1</div>
              <div className="step-content">
                <h5 className="step-title">Download & Open the DMG Installer</h5>
                <p className="step-desc">
                  Download the <strong>Apple Silicon</strong> DMG (M-series Macs) or the <strong>Intel</strong> DMG and double-click to mount the virtual disk image.
                </p>
              </div>
            </li>

            <li className="guide-step-item">
              <div className="step-badge">2</div>
              <div className="step-content">
                <h5 className="step-title">Drag to Applications Folder</h5>
                <p className="step-desc">
                  Drag the <strong>StealthAI</strong> application icon directly into the <strong>Applications</strong> shortcut folder inside the DMG window.
                </p>
              </div>
            </li>

            <li className="guide-step-item">
              <div className="step-badge">3</div>
              <div className="step-content">
                <h5 className="step-title">Grant macOS System Permissions</h5>
                <p className="step-desc">
                  StealthAI requires two standard system privacy permissions:
                </p>
                <div className="permissions-checklist">
                  <div className="perm-item">
                    <Mic size={14} className="text-emerald" />
                    <span><strong>Microphone:</strong> Used for real-time speech captioning.</span>
                  </div>
                  <div className="perm-item">
                    <EyeOff size={14} className="text-emerald" />
                    <span><strong>Screen Recording:</strong> Used for LeetCode problem / architecture diagram OCR snapshots.</span>
                  </div>
                </div>
                <span className="perm-note">
                  Navigate to <strong>System Settings → Privacy & Security</strong> to ensure both are toggled ON.
                </span>
              </div>
            </li>

            <li className="guide-step-item highlight-step">
              <div className="step-badge">4</div>
              <div className="step-content">
                <h5 className="step-title">macOS Gatekeeper / Unsigned Binary Tip</h5>
                <p className="step-desc">
                  If macOS prompts: <em>"StealthAI cannot be opened because Apple cannot check it for malicious software"</em>, open Terminal and run this one-line command:
                </p>
                <div className="code-snippet-box">
                  <code>xattr -cr /Applications/StealthAI.app</code>
                  <button
                    className="btn-snippet-copy"
                    onClick={() => handleCopy("xattr -cr /Applications/StealthAI.app", "Gatekeeper command")}
                  >
                    {copiedItem === "Gatekeeper command" ? (
                      <>
                        <Check size={14} className="text-emerald" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="step-desc-hint">
                  This turns off a macOS safety check for this app. Only do it if you got the app from the official releases page.
                </p>
              </div>
            </li>
          </ol>
        </div>
      ) : (
        <div className="os-guide-block">
          <div className="guide-header-row">
            <Monitor size={20} className="text-emerald" />
            <h4>Windows Installation & Stealth Setup Guide</h4>
          </div>

          <ol className="guide-steps-list">
            <li className="guide-step-item">
              <div className="step-badge">1</div>
              <div className="step-content">
                <h5 className="step-title">Launch Installer</h5>
                <p className="step-desc">
                  Double click the downloaded <strong>Setup</strong> file. The installer will extract application assets into your user profile.
                </p>
              </div>
            </li>

            <li className="guide-step-item highlight-step">
              <div className="step-badge">2</div>
              <div className="step-content">
                <h5 className="step-title">Windows Defender SmartScreen Notice</h5>
                <p className="step-desc">
                  Because StealthAI is not code-signed, Windows SmartScreen may show <em>"Windows protected your PC"</em>.
                </p>
                <div className="smartscreen-guidance">
                  <span className="guide-crumb">1. Click <strong>"More info"</strong></span>
                  <ChevronRight size={14} />
                  <span className="guide-crumb">2. Click <strong>"Run anyway"</strong></span>
                </div>
              </div>
            </li>

            <li className="guide-step-item">
              <div className="step-badge">3</div>
              <div className="step-content">
                <h5 className="step-title">Microphone Privacy Setting</h5>
                <p className="step-desc">
                  Ensure microphone permissions are enabled: Go to <strong>Settings → Privacy & Security → Microphone</strong> and verify <em>"Let desktop apps access your microphone"</em> is toggled <strong>ON</strong>.
                </p>
              </div>
            </li>

            <li className="guide-step-item">
              <div className="step-badge">4</div>
              <div className="step-content">
                <h5 className="step-title">Global Hotkeys & Invisible HUD</h5>
                <p className="step-desc">
                  Launch from the Desktop icon. Use system-wide shortcut <code>Ctrl+\</code> or <code>Ctrl+Shift+H</code> to toggle HUD overlay visibility anywhere.
                </p>
              </div>
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
