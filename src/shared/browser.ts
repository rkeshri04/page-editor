/** `browser` exists on Firefox (promise API); Chrome MV3 exposes the same promise API on `chrome`. */
type Api = typeof chrome;
export const api: Api = (globalThis as unknown as { browser?: Api }).browser ?? chrome;
