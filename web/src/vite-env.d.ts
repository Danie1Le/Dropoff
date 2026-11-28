/** Build-time settings the app reads (Vite inlines `VITE_` variables). */
interface ImportMetaEnv {
  /** Map tile URL template, `{z}/{x}/{y}` style; OpenStreetMap when unset. */
  readonly VITE_TILE_URL?: string;
}
