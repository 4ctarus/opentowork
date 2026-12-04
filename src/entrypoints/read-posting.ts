import { readPosting } from '@/lib/posting/read'

/** Injected into the active tab when the user asks to analyze it; `executeScript` returns what it reads. */
export default defineUnlistedScript(() => readPosting(document, location.href))
