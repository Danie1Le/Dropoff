/** Build-time settings the app reads (Vite inlines `VITE_` variables). */
interface ImportMetaEnv {
  /** Map tile URL template, `{z}/{x}/{y}` style; OpenStreetMap when unset. */
  readonly VITE_TILE_URL?: string;
  /** HTML credit for those tiles; OpenStreetMap's when unset, so set it whenever the URL points elsewhere. */
  readonly VITE_TILE_ATTRIBUTION?: string;
  /** `1` builds the demo: the services are simulated in the browser (src/demo). */
  readonly VITE_DEMO?: string;
}
