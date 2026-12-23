import type { ComponentType } from 'react'

/** What every scene module exports, so the page and the recorder read one source of truth. */
export interface SceneModule {
  default: ComponentType
  /** One full loop of the scene's script, in ms. The recorder films exactly this long. */
  LOOP_MS: number
  /** The moment of the loop that tells the story on its own: the poster frame. */
  POSTER_MS: number
  /** True when the video ends on its result and the next loop starts with a cut (the script's first step resets the
   * scene). The recorder then does not expect the frame after the last one to be a loop start. */
  ENDS_WITH_CUT?: boolean
}

/** One entry per scene folder. Add a scene by adding its folder and one line here. */
export const scenes: Record<string, () => Promise<SceneModule>> = {
  banner: () => import('./banner'),
  link: () => import('./link'),
  ai: () => import('./ai'),
  inbox: () => import('./inbox'),
  'new-sender': () => import('./new-sender'),
  'likely-phishing': () => import('./likely-phishing'),
  headers: () => import('./headers'),
  'headers-click': () => import('./headers-click'),
}
