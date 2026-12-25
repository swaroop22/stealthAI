import { useState } from "react";
import { Apple, Check, Copy, Download, ExternalLink, FileCheck, Info, Layers, Lock, Monitor, Terminal } from "lucide-react";
import { DesktopComparison } from "./DesktopComparison";
import { InstallGuide } from "./InstallGuide";
import { RELEASES_URL, REPO_URL, type DesktopOs, type ReleaseState } from "./useRelease";

type ShowToast = (text: string, type: "info" | "success" | "error") => void;
type Tab = "downloads" | "instructions" | "comparison" | "checksums";

export function useCopy(showToast: ShowToast) {
  const [copiedItem, setCopiedItem] = useState<string | null>(null);
  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      showToast(`Could not copy ${label}`, "error");
      return;
    }
    setCopiedItem(label);
    showToast(`Copied ${label} to clipboard!`, "success");
    setTimeout(() => setCopiedItem(null), 2500);
  };
  return { copiedItem, handleCopy };
}

function NoInstallers({ release, activeOs }: { release: ReleaseState; activeOs: DesktopOs }) {
  const osName = activeOs === "mac" ? "macOS" : "Windows";
  if (release.status === "loading") return <p className="card-description">Checking for installers…</p>;
  return (
    <div className="download-requirements-strip" role="status">
      <Info size={16} className="text-cyan shrink-0" />
      <div className="requirements-text">
        {release.status === "error" ? (
          <span>
            Could not reach GitHub to list the installers. Try again later, or open the{" "}
            <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">releases page</a>.
          </span>
        ) : (
          <span>
            No {osName} installer has been published yet. To build one, clone the{" "}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">repository</a>, then run <code>npm install</code> and{" "}
            <code>npm run electron:build:{activeOs}</code>.
          </span>
        )}
      </div>
    </div>
  );
}

interface DownloadTabsProps {
  release: ReleaseState;
  activeOs: DesktopOs;
  showToast: ShowToast;
}

/** Installers, setup guide, comparison and checksums. Shared by the modal and the full page. */
export function DownloadTabs({ release, activeOs, showToast }: DownloadTabsProps) {
  const [activeTab, setActiveTab] = useState<Tab>("downloads");
  const { copiedItem, handleCopy } = useCopy(showToast);
  const all = release.status === "ready" ? release.installers : [];
  const installers = all.filter((i) => i.os === activeOs);
  const withHash = all.filter((i) => i.sha256);

  const tabs = [
    { id: "downloads", label: "Installers & Binaries", Icon: Download },
    { id: "instructions", label: "Installation Guide", Icon: Terminal },
    { id: "comparison", label: "Desktop vs Web", Icon: Layers },
    { id: "checksums", label: "Integrity & SHA-256", Icon: FileCheck }
  ] as const;

  return (
    <>
      <div className="download-nav-tabs">
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} className={`download-tab-btn ${activeTab === id ? "active" : ""}`} onClick={() => setActiveTab(id)}>
            <Icon size={15} />
            <span>{label}</span>
            {id === "downloads" && installers.length > 0 && <span className="tab-count-pill">{installers.length}</span>}
          </button>
        ))}
      </div>

      <div className="modal-body download-modal-body">
        <div className="download-tab-content">
          {activeTab === "downloads" && installers.length === 0 && <NoInstallers release={release} activeOs={activeOs} />}

          {activeTab === "downloads" && installers.length > 0 && (
            <>
              <div className="download-cards-grid">
                {installers.map((item) => (
                  <div key={item.fileName} className={`download-card ${item.recommended ? "recommended-card" : ""}`}>
                    {item.recommended && (
                      <div className="recommended-ribbon">
                        <span>RECOMMENDED</span>
                      </div>
                    )}
                    <div className="download-card-header">
                      <div className="card-platform-icon">
                        {item.os === "mac" ? <Apple size={26} /> : <Monitor size={26} />}
                      </div>
                      <div className="card-title-group">
                        <h4 className="card-asset-title">{item.title}</h4>
                        <div className="card-meta-row">
                          <span className="card-arch-pill">{item.arch}</span>
                          <span className="card-size-pill">{item.size}</span>
                        </div>
                      </div>
                    </div>
                    <div className="download-card-actions">
                      <a
                        className={`btn-primary-download ${item.recommended ? "btn-glow" : ""}`}
                        href={item.url}
                        rel="noopener noreferrer"
                        onClick={() => showToast(`Starting download: ${item.fileName} (${item.size})`, "info")}
                      >
                        <Download size={16} />
                        <span>Download {item.type}</span>
                      </a>
                      <div className="download-secondary-actions">
                        <button
                          className="btn-copy-filename"
                          onClick={() => handleCopy(item.fileName, "Filename")}
                          title="Copy installer file name"
                        >
                          <Copy size={13} />
                          <span>{item.fileName}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="download-requirements-strip">
                <Info size={16} className="text-cyan shrink-0" />
                <div className="requirements-text">
                  {activeOs === "mac" ? (
                    <span>Requires <strong>macOS 12.0 (Monterey)</strong> or later.</span>
                  ) : (
                    <span>Requires <strong>Windows 10 (64-bit)</strong> or <strong>Windows 11</strong>.</span>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === "instructions" && (
            <InstallGuide activeOs={activeOs} copiedItem={copiedItem} handleCopy={handleCopy} />
          )}

          {activeTab === "comparison" && <DesktopComparison />}

          {activeTab === "checksums" && (
            <div className="checksums-container">
              <div className="checksums-header">
                <Lock size={18} className="text-cyan" />
                <div>
                  <h4>SHA-256 Checksums</h4>
                  <p>Compare these with your downloaded file. They are calculated by GitHub when a release is uploaded.</p>
                </div>
              </div>
              {withHash.length === 0 ? (
                <p className="card-description">No checksums are available, because no installers have been published.</p>
              ) : (
                <div className="checksum-list">
                  {withHash.map((item) => (
                    <div key={item.fileName} className="checksum-card">
                      <div className="checksum-card-top">
                        <div className="file-info-group">
                          <span className="file-os-badge">{item.os.toUpperCase()}</span>
                          <strong className="file-name-text">{item.fileName}</strong>
                          <span className="file-size-tag">({item.size})</span>
                        </div>
                        <button className="btn-checksum-copy" onClick={() => handleCopy(item.sha256!, `${item.fileName} Hash`)}>
                          {copiedItem === `${item.fileName} Hash` ? <Check size={14} /> : <Copy size={14} />}
                          <span>Copy SHA-256</span>
                        </button>
                      </div>
                      <div className="hash-code-block">
                        <code>{item.sha256}</code>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="verification-terminal-tip">
                <Terminal size={16} className="text-emerald shrink-0" />
                <div>
                  <strong>Verification command:</strong>
                  <div className="code-inline-row">
                    <code>{activeOs === "mac" ? "shasum -a 256 <file>" : "CertUtil -hashfile <file> SHA256"}</code>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function DownloadLinks({ showToast }: { showToast: ShowToast }) {
  const { handleCopy } = useCopy(showToast);
  return (
    <div className="footer-links-group">
      <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
        <ExternalLink size={14} />
        <span>GitHub Repository</span>
      </a>
      <span className="footer-divider">•</span>
      <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
        <FileCheck size={14} />
        <span>All Releases</span>
      </a>
      <span className="footer-divider">•</span>
      <button className="footer-link-btn" onClick={() => handleCopy(RELEASES_URL, "Releases URL")}>
        <Copy size={13} />
        <span>Share Download Link</span>
      </button>
    </div>
  );
}
