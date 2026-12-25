import { useEffect, useState } from "react";

export const REPO_URL = "https://github.com/swaroop22/stealthAI";
export const RELEASES_URL = `${REPO_URL}/releases`;
const LATEST_RELEASE_API = "https://api.github.com/repos/swaroop22/stealthAI/releases/latest";

export type DesktopOs = "mac" | "win";

export interface Installer {
  fileName: string;
  url: string;
  os: DesktopOs;
  title: string;
  arch: string;
  type: string;
  size: string;
  recommended: boolean;
  /** Computed by GitHub at upload; absent on old releases. */
  sha256?: string;
}

export type ReleaseState =
  | { status: "loading" }
  | { status: "ready"; version: string; installers: Installer[] }
  | { status: "none" }
  | { status: "error" };

/** Describes a published file, or returns null if it is not an installer. */
export function toInstaller(asset: any): Installer | null {
  const fileName: string = asset?.name ?? "";
  // GitHub replaces spaces in uploaded file names with dots
  const isSetup = /setup/i.test(fileName);
  const isArm = /arm64/i.test(fileName);
  const common = {
    fileName,
    url: asset?.browser_download_url,
    size: `${Math.round((asset?.size ?? 0) / 1024 / 1024)} MB`,
    sha256: /^sha256:[0-9a-f]{64}$/.test(asset?.digest ?? "") ? asset.digest.slice(7) : undefined
  };
  if (/\.exe$/i.test(fileName)) {
    return {
      ...common,
      os: "win",
      title: isSetup ? "Windows Setup Installer" : "Windows Portable Binary",
      arch: "x64",
      type: isSetup ? "Installer" : "Portable App",
      recommended: isSetup
    };
  }
  if (/\.dmg$|-mac\.zip$/i.test(fileName)) {
    const isDmg = /\.dmg$/i.test(fileName);
    return {
      ...common,
      os: "mac",
      title: `${isArm ? "Apple Silicon" : /universal/i.test(fileName) ? "macOS Universal" : "macOS Intel"}${isDmg ? "" : " (ZIP)"}`,
      arch: isArm ? "ARM64" : /universal/i.test(fileName) ? "Universal" : "Intel 64-bit",
      type: isDmg ? "DMG Installer" : "ZIP Archive",
      recommended: isDmg && isArm
    };
  }
  return null;
}

/** Lists the installers that are really published, instead of assuming file names. */
export function useRelease(): ReleaseState {
  const [state, setState] = useState<ReleaseState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const load = async (): Promise<ReleaseState> => {
      const response = await fetch(LATEST_RELEASE_API, { signal: controller.signal });
      if (response.status === 404) return { status: "none" };
      if (!response.ok) return { status: "error" };
      const release = await response.json();
      const installers = (release.assets ?? []).map(toInstaller).filter(Boolean) as Installer[];
      return installers.length > 0 ? { status: "ready", version: release.tag_name, installers } : { status: "none" };
    };
    load()
      .catch((): ReleaseState => ({ status: "error" }))
      .then((next) => {
        if (!controller.signal.aborted) setState(next);
      });
    return () => controller.abort();
  }, []);

  return state;
}

export function detectOs(): DesktopOs | "other" {
  const nav = window.navigator as any;
  const platform = `${nav.userAgentData?.platform ?? nav.platform ?? ""} ${nav.userAgent ?? ""}`;
  if (/mac/i.test(platform)) return "mac";
  return /win/i.test(platform) ? "win" : "other";
}
