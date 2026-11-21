/**
 * `tsc` needs a module shape for the renderer's SFCs in the test project; only
 * `vue-tsc` reads templates, and tests mount the built component. The web
 * project never includes this file, so the real component types are not
 * widened there.
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>
  export default component
}
