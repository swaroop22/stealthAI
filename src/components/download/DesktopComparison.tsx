import { Cpu, HardDrive, Info, Layers, ShieldCheck, Sparkles, X, Zap } from "lucide-react";

export function DesktopComparison() {
  return (
    <div className="comparison-table-wrapper">
      <table className="comparison-table">
        <thead>
          <tr>
            <th className="feature-col">Feature & Capability</th>
            <th className="desktop-col highlight-header">
              <div className="col-header-group">
                <Sparkles size={16} className="text-emerald" />
                <span>StealthAI Desktop</span>
                <span className="badge-native">PRO</span>
              </div>
            </th>
            <th className="web-col">
              <span>Web Browser Version</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="feature-cell">
              <strong>Screen Share Invisibility</strong>
              <p className="feature-note">Hides AI overlay from Zoom, Google Meet, Teams, Discord</p>
            </td>
            <td className="desktop-cell">
              <div className="feature-status success">
                <ShieldCheck size={18} className="text-emerald" />
                <span>100% Invisible via <code>setContentProtection</code></span>
              </div>
            </td>
            <td className="web-cell">
              <div className="feature-status failure">
                <X size={16} className="text-red" />
                <span>Visible in browser tab sharing</span>
              </div>
            </td>
          </tr>

          <tr>
            <td className="feature-cell">
              <strong>Native On-Device Speech Recognition</strong>
              <p className="feature-note">Words appear as you speak</p>
            </td>
            <td className="desktop-cell">
              <div className="feature-status success">
                <Zap size={18} className="text-emerald" />
                <span>Apple speech recognition (macOS only)</span>
              </div>
            </td>
            <td className="web-cell">
              <div className="feature-status warning">
                <Info size={16} className="text-amber" />
                <span>Web Speech API (Internet reliant)</span>
              </div>
            </td>
          </tr>

          <tr>
            <td className="feature-cell">
              <strong>Local Audio Recording</strong>
              <p className="feature-note">Saves microphone audio to a file as you go</p>
            </td>
            <td className="desktop-cell">
              <div className="feature-status success">
                <HardDrive size={18} className="text-emerald" />
                <span>Direct computer disk stream</span>
              </div>
            </td>
            <td className="web-cell">
              <div className="feature-status warning">
                <Info size={16} className="text-amber" />
                <span>Browser memory blob only</span>
              </div>
            </td>
          </tr>

          <tr>
            <td className="feature-cell">
              <strong>Global System Hotkeys</strong>
              <p className="feature-note">Toggle HUD anywhere without losing IDE focus</p>
            </td>
            <td className="desktop-cell">
              <div className="feature-status success">
                <Cpu size={18} className="text-emerald" />
                <span>System-wide global listeners</span>
              </div>
            </td>
            <td className="web-cell">
              <div className="feature-status failure">
                <X size={16} className="text-red" />
                <span>Only when browser tab has focus</span>
              </div>
            </td>
          </tr>

          <tr>
            <td className="feature-cell">
              <strong>Floating Translucent HUD Window</strong>
              <p className="feature-note">Stays on top of VS Code, LeetCode, HackerRank</p>
            </td>
            <td className="desktop-cell">
              <div className="feature-status success">
                <Layers size={18} className="text-emerald" />
                <span>Always-on-top overlay</span>
              </div>
            </td>
            <td className="web-cell">
              <div className="feature-status failure">
                <X size={16} className="text-red" />
                <span>Standard webpage container</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
