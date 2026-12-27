const repository = "btweris-spec/ajay-mobile-shop-app";
const releaseRoot = "https://github.com/" + repository + "/releases/download/latest/";
const githubOptions = {cache: "no-store", redirect: "follow", headers: {"User-Agent": "ComboSolution"}} as const;
export const apkUrl = "https://rajmobile.shop/api/app/latest";

export async function getAppRelease() {
  const response = await fetch(releaseRoot + "latest.json", {...githubOptions, signal: AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error("Release not ready");
  const data = await response.json();
  if (data.available === false || typeof data.versionName !== "string" || !/^\d+\.\d+\.\d+$/.test(data.versionName)
      || !Number.isSafeInteger(data.versionCode) || data.versionCode <= 0
      || (data.sha256 != null && !/^[0-9a-f]{64}$/i.test(data.sha256))) throw new Error("Invalid release");
  const versionName: string = data.versionName;
  const fileName = "Combo Solution " + versionName + ".apk";
  const asset = "Combo-Solution-" + versionName + ".apk";
  if (data.fileName != null && data.fileName !== asset) throw new Error("Unexpected release asset");
  const manifest = {
    versionName, versionCode: Number(data.versionCode), apkUrl, fileName,
    sha256: String(data.sha256 ?? ""),
    releaseNotes: data.releaseNotes || (versionName === "3.7.0"
      ? "New Combo Solution icon and name, PCB search for Charging Flex, and updated offline catalog."
      : "Combo Solution " + versionName + " is ready to install."),
    available: true,
  };
  return {manifest, asset: data.fileName ? asset : null};
}

// Support older manifests during rollout. Match the exact published version, never sort by brand.
export async function getReleaseUrl(release: Awaited<ReturnType<typeof getAppRelease>>) {
  if (release.asset) return releaseRoot + release.asset;
  const response = await fetch("https://api.github.com/repos/" + repository + "/releases/tags/latest",
    {...githubOptions, signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error("Release unavailable");
  const {assets} = await response.json() as {assets: {name:string}[]};
  const suffix = "-" + release.manifest.versionName + ".apk";
  const match = assets.find(({name}) => /^[a-z0-9-]+-\d+\.\d+\.\d+\.apk$/i.test(name) && name.endsWith(suffix));
  if (!match) throw new Error("Version unavailable");
  return releaseRoot + match.name;
}
