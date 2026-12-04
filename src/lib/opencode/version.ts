/**
 * The opencode release the panel was verified with (decision 0001): its plugin API, which gives the agent the display
 * tools, has no published types or compatibility promise yet.
 */
export const MIN_OPENCODE_VERSION = '2.3.2'

type Parsed = { numbers: [number, number, number]; preRelease: boolean }

function parse(version: string): Parsed | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.exec(version.trim())
  if (!match) return null
  return {
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    preRelease: match[4] !== undefined,
  }
}

/** Whether `version` is at least `minimum`. A pre-release counts as earlier than its release. */
export function isSupportedVersion(
  version: string,
  minimum: string = MIN_OPENCODE_VERSION,
): boolean {
  const candidate = parse(version)
  const floor = parse(minimum)
  if (!candidate || !floor) return false
  for (let index = 0; index < 3; index++) {
    const difference = candidate.numbers[index]! - floor.numbers[index]!
    if (difference !== 0) return difference > 0
  }
  return !candidate.preRelease || floor.preRelease
}
