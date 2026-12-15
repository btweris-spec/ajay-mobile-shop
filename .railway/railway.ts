import { defineRailway, github, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const ajayMobileShopVolume = volume("ajay-mobile-shop-volume", { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "asia-southeast1-eqsg3a", sizeMB: 500 });
  const ajayMobileShop = service("ajay-mobile-shop", {
    source: github("btweris-spec/ajay-mobile-shop", { branch: "main", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "RAILPACK" },
    replicas: { "asia-southeast1-eqsg3a": 1 },
    domains: ["rajmobile.shop"],
    volumeMounts: { "/data": { ...ajayMobileShopVolume, backupSchedules: ["DAILY", "WEEKLY", "MONTHLY"] } },
  });

  return project("appealing-youth", {
    id: "44f61605-cf42-4489-bf6d-8b96e08bb919",
    variables: { managed: false },
    resources: [ajayMobileShop, ajayMobileShopVolume],
  });
});
