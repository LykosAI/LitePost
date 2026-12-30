import type { Environment } from "@/store/environments"

/**
 * The environment variable name an OpenAPI import writes request URLs against.
 *
 * Kept in its own module so the two import modals and the toggle can share it
 * without importing components from each other.
 */
export const DEFAULT_BASE_URL_VARIABLE = "baseUrl"

/**
 * Where an import stores its `{{baseUrl}}` value.
 *
 * Importing used to require an environment to already exist and be active —
 * otherwise the collection arrived with every request pointing at an undefined
 * variable and a toast telling you to go make one. The dialog now asks
 * up front and can create the environment itself.
 */
export type ImportEnvironmentTarget =
  | { kind: "existing"; id: string }
  | { kind: "new"; name: string }

/** A name for a freshly created environment: the API's title, else its host. */
export function suggestEnvironmentName(specTitle: string | undefined, baseUrl: string): string {
  const title = specTitle?.trim()
  if (title) return title
  try {
    return new URL(baseUrl).host || "New Environment"
  } catch {
    return "New Environment"
  }
}

/**
 * Pick the environment an import should write into when the user has not said.
 *
 * The active environment wins when it can take the variable without clobbering
 * anything. If it already defines `{{baseUrl}}` for some other API, silently
 * overwriting it would break that API's collection, so a new environment is
 * proposed instead.
 */
export function defaultImportEnvironmentTarget(
  environments: Environment[],
  activeEnvironmentId: string | null,
  baseUrl: string,
  suggestedName: string,
  variableName: string = DEFAULT_BASE_URL_VARIABLE
): ImportEnvironmentTarget {
  const active = environments.find((env) => env.id === activeEnvironmentId)
  if (active) {
    const existing = active.variables[variableName]
    if (!existing || normalizeUrl(existing) === normalizeUrl(baseUrl)) {
      return { kind: "existing", id: active.id }
    }
  }
  return { kind: "new", name: suggestedName }
}

/** Whether writing `value` into this environment would replace a different one. */
export function wouldOverwriteVariable(
  environment: Environment | undefined,
  value: string,
  variableName: string = DEFAULT_BASE_URL_VARIABLE
): string | null {
  const existing = environment?.variables[variableName]
  if (!existing || normalizeUrl(existing) === normalizeUrl(value)) return null
  return existing
}

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, "")
