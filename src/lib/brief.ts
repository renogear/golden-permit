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

export const briefEdition = () => window.__gpBriefEd?.() ?? null
export const briefSetbacks = () => window.__gpBriefSetbacks?.() ?? null
export const briefApp = () => window.__gpBriefApp?.() ?? null
export const briefTag = () => window.__gpBriefTag?.() ?? ''
export const briefFacts = () => window.__gpBriefFacts?.() ?? []
export const hasBrief = () => !!window.__gpBriefGet?.()
export const openBrief = () => window.__gpOpenBrief?.()
