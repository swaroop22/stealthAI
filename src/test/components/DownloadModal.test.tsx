import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DownloadModal } from "../../components/DownloadModal";
import { DownloadView } from "../../components/DownloadView";
import { toInstaller } from "../../components/download/useRelease";

const HASH = "a".repeat(64);
const asset = (name: string) => ({
  name,
  size: 150 * 1024 * 1024,
  digest: `sha256:${HASH}`,
  browser_download_url: `https://github.com/swaroop22/stealthAI/releases/download/v9.1.0/${name}`
});
const RELEASE = {
  tag_name: "v9.1.0",
  assets: ["StealthAI-9.1.0-arm64.dmg", "StealthAI-9.1.0.dmg", "StealthAI.Setup.9.1.0.exe", "StealthAI.9.1.0.exe", "latest-mac.yml"].map(asset)
};

describe("Download UI", () => {
  const showToast = vi.fn();
  const onClose = vi.fn();
  const respond = (response: () => Response) => vi.stubGlobal("fetch", vi.fn(async () => response()));
  const openModal = () => render(<DownloadModal isOpen onClose={onClose} showToast={showToast} />);

  beforeEach(() => {
    vi.clearAllMocks();
    respond(() => Response.json(RELEASE));
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("renders nothing and fetches nothing while closed", () => {
    render(<DownloadModal isOpen={false} onClose={onClose} showToast={showToast} />);
    expect(screen.queryByText(/Download StealthAI Desktop/i)).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("links to the published files for each OS", async () => {
    openModal();
    expect(await screen.findByText("v9.1.0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /macOS/ }));
    const links = screen.getAllByRole("link", { name: /Download DMG Installer/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([RELEASE.assets[0], RELEASE.assets[1]].map((a) => a.browser_download_url));

    fireEvent.click(screen.getByRole("button", { name: /Windows/ }));
    expect(screen.getByText("Windows Setup Installer")).toBeInTheDocument();
    expect(screen.getByText("Windows Portable Binary")).toBeInTheDocument();
  });

  it("says so when nothing is published, and shows how to build", async () => {
    respond(() => new Response("", { status: 404 }));
    openModal();
    fireEvent.click(screen.getByRole("button", { name: /Windows/ }));
    expect(await screen.findByText(/No Windows installer has been published yet/)).toBeInTheDocument();
    expect(screen.getByText("npm run electron:build:win")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Integrity/ }));
    expect(screen.getByText(/No checksums are available/)).toBeInTheDocument();
  });

  it("reports when GitHub cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    openModal();
    expect(await screen.findByText(/Could not reach GitHub/)).toBeInTheDocument();
  });

  it("shows GitHub's checksums and copies them", async () => {
    openModal();
    await screen.findByText("v9.1.0");
    fireEvent.click(screen.getByRole("button", { name: /Integrity/ }));
    expect(screen.getAllByText(HASH)).toHaveLength(4);
    fireEvent.click(screen.getAllByRole("button", { name: /Copy SHA-256/ })[0]);
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringContaining("Copied"), "success"));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(HASH);
  });

  it("shows the guide and comparison tabs", () => {
    openModal();
    fireEvent.click(screen.getByRole("button", { name: /Windows/ }));
    fireEvent.click(screen.getByRole("button", { name: /Installation Guide/ }));
    expect(screen.getByText("Ctrl+Shift+H")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Desktop vs Web/ }));
    expect(screen.getByText("Local Audio Recording")).toBeInTheDocument();
  });

  it("closes", () => {
    openModal();
    fireEvent.click(screen.getByLabelText("Close download modal"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders the full page version", async () => {
    const onSwitchToHUD = vi.fn();
    render(<DownloadView showToast={showToast} onSwitchToHUD={onSwitchToHUD} />);
    expect(await screen.findByText(/v9.1.0/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Launch In-Browser HUD"));
    expect(onSwitchToHUD).toHaveBeenCalled();
  });

  it("ignores files that are not installers, and malformed checksums", () => {
    expect(toInstaller(asset("latest.yml"))).toBeNull();
    expect(toInstaller(asset("StealthAI-9.1.0.dmg.blockmap"))).toBeNull();
    expect(toInstaller({ ...asset("StealthAI-9.1.0-arm64-mac.zip"), digest: null })).toMatchObject({ os: "mac", arch: "ARM64", sha256: undefined });
  });
});
