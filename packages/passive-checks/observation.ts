// What the passive checks look at. Collected by scanner/observe.ts. It holds RAW page content (scripts, HTML, headers a page's own code sent), so it lives only in memory for the length of
// one check run: it is never stored, logged, exported or sent to a model. Findings carry masked evidence only. Cookie values are never even copied into it.
export type Doc = { url: string; status: number; headers: Record<string, string> };
export type Req = { url: string; method: string; type: string; thirdParty: boolean; headers: Record<string, string>; page: string };
export type Script = { url: string; inline: boolean; thirdParty: boolean; text: string };
export type Cookie = { name: string; domain: string; secure: boolean; httpOnly: boolean; sameSite: string; lifetimeDays: number | null; page: string };
export type Field = { type: string; name: string; autocomplete: string };
export type Form = { page: string; action: string; method: string; fields: Field[]; captcha: boolean; inFrame: boolean };
export type PageSeen = { url: string; role: 'home' | 'login' | 'signup' | 'reset' | 'payment' | 'other'; status: number; headers: Record<string, string>; html: string; text: string; forms: Form[]; storageKeys: string[];
  assets: { url: string; kind: 'script' | 'style' | 'font' | 'frame'; integrity: boolean; thirdParty: boolean }[]; consent: boolean; links: string[] };
export type Route = { url: string; foundIn: 'link' | 'sitemap' | 'robots'; status: number; type: string; body: string };
export type Observation = {
  url: string; finalUrl: string; origin: string;
  pages: PageSeen[]; requests: Req[]; responses: Doc[]; scripts: Script[]; cookies: Cookie[];
  sourceMaps: { url: string; hasContent: boolean; text: string }[]; routes: Route[];
  robots: { status: number | null }; sitemap: { status: number | null };
  httpRedirect: { checked: boolean; toHttps: boolean | null; why?: string };
  certificate: { checked: boolean; valid: boolean | null; expiresInDays: number | null; why?: string };
  /** What could not be looked at, in words a report can show. */
  limits: string[];
};
