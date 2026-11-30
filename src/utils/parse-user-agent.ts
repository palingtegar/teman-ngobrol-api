import { t } from "../i18n";

export function parseBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\//i.test(ua)) return "Opera";
  if (/Chrome\//i.test(ua)) return "Chrome";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Safari\//i.test(ua)) return "Safari";
  return "Browser";
}

export function parseOS(ua: string): string {
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) {
    const ver = ua.match(/Android\s([\d.]+)/)?.[1];
    return ver ? `Android ${ver.split(".")[0]}` : "Android";
  }
  if (/Windows NT/i.test(ua)) {
    const map: Record<string, string> = {
      "10.0": "Windows 11/10",
      "6.3": "Windows 8.1",
      "6.2": "Windows 8",
      "6.1": "Windows 7",
    };
    const nt = ua.match(/Windows NT ([\d.]+)/)?.[1] ?? "";
    return map[nt] ?? "Windows";
  }
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
  if (/Linux/i.test(ua)) return "Linux";
  return t("device.unknown");
}

export function formatIP(ip: string | null | undefined): string {
  if (!ip) return t("device.unknownIp");
  if (ip === "::1" || ip === "127.0.0.1") return "localhost";
  return ip;
}

export function parseUserAgent(
  ua: string | null | undefined,
  ip?: string | null,
): string {
  if (!ua) return `${t("device.unknown")} (${formatIP(ip)})`;
  return `${t("device.on", { browser: parseBrowser(ua), os: parseOS(ua) })} (${formatIP(ip)})`;
}
