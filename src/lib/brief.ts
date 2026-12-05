/*
  Hooks into public/brief.js, the project brief. brief.js loads as a plain script before the app
  and defines these on window; every call is optional so the app still works without it.
*/
export type BriefEdition = { y: number; date: string; dateTxt: string }
export type BriefSetbacks = { front: number | null; side: number | null; rear: number | null; district: string; kind?: string; ca: boolean }

declare global {
  interface Window {
    __gpOpenBrief?: () => void
    __gpBriefGet?: () => unknown
    __gpBriefEd?: () => BriefEdition | null
    __gpBriefSetbacks?: () => BriefSetbacks | null
    __gpBriefApp?: () => { jurisdiction: string; kind: string | null } | null
    __gpBriefTag?: () => string
    __gpBriefFacts?: () => [string, string][]
    __gpAuthLabel?: (v: string) => string
    __gpAuthInput?: (host: HTMLElement, value: string, onPick: (v: string) => void) => void
    /* set by the app for brief.js and the demo film */
    __gpDemo?: () => void
    __gpUpload?: () => void
    __gpOnFile?: (f: File) => void
  }
}

/* No window in the Node evaluation harness: every hook reads as absent there */
const w = (): Partial<Window> => (typeof window === 'undefined' ? {} : window)
export const briefEdition = () => w().__gpBriefEd?.() ?? null
export const briefSetbacks = () => w().__gpBriefSetbacks?.() ?? null
export const briefApp = () => w().__gpBriefApp?.() ?? null
export const briefTag = () => w().__gpBriefTag?.() ?? ''
export const briefFacts = () => w().__gpBriefFacts?.() ?? []
export const hasBrief = () => !!w().__gpBriefGet?.()
export const briefDate = (): string | null => ((w().__gpBriefGet?.() as { date?: string } | null)?.date ?? null)
export const openBrief = () => w().__gpOpenBrief?.()
