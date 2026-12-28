export const instagramLink = "https://rajmobile.shop/?utm_source=instagram";

export function fromInstagram(url: string, referrer: string, agent: string) {
  const source = new URL(url).searchParams.get("utm_source")?.toLowerCase();
  if (source) return source === "instagram" || source === "ig";
  if (/\bInstagram\b/i.test(agent)) return true;
  if (!referrer) return false;
  try {
    const ref = new URL(referrer);
    if (ref.hostname === "instagram.com" || ref.hostname.endsWith(".instagram.com")) return true;
    return ref.origin === new URL(url).origin && /^(ig|instagram)$/i.test(ref.searchParams.get("utm_source") || "");
  } catch { return false; }
}
