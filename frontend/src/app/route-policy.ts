/** Resolve retired links and hide pricing without changing account entitlements. */
export function resolveLaunchPath(path: string, origin: string, pricingEnabled: boolean): string {
  const url = new URL(path, origin);
  const pathname = url.pathname.replace(/\/+$/, "");
  const isRetiredPath = ["/beta", "/waitlist", "/beta-approvals"].includes(pathname);

  if (isRetiredPath || url.searchParams.get("waitlist") === "open") {
    url.pathname = pricingEnabled ? "/pricing" : "/problems";
    url.searchParams.delete("join");
  }
  if (!pricingEnabled && pathname === "/pricing") {
    url.pathname = "/problems";
  }
  url.searchParams.delete("waitlist");

  return url.pathname + url.search + url.hash;
}
