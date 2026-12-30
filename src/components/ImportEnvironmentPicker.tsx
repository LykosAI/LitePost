import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useEnvironmentStore } from "@/store/environments"
import { useThemeClass } from "@/hooks/useThemeClass"
import { Plus } from "lucide-react"
import {
  DEFAULT_BASE_URL_VARIABLE,
  ImportEnvironmentTarget,
  wouldOverwriteVariable,
} from "./openapiImportShared"

const NEW_ENVIRONMENT = "__new__"

interface ImportEnvironmentPickerProps {
  value: ImportEnvironmentTarget
  onChange: (target: ImportEnvironmentTarget) => void
  /** The value about to be written, so a clash with an existing one is visible. */
  baseUrl: string
}

/**
 * Chooses which environment receives `{{baseUrl}}` during an OpenAPI import.
 *
 * Lives inside the import dialog so the whole job — spec, base URL, the
 * environment that holds it — happens in one place, instead of "import, read
 * the toast, close the panel, open Environments, create one, come back".
 */
export function ImportEnvironmentPicker({ value, onChange, baseUrl }: ImportEnvironmentPickerProps) {
  const themeClass = useThemeClass()
  const { environments, activeEnvironmentId } = useEnvironmentStore()

  const selectedId = value.kind === "existing" ? value.id : NEW_ENVIRONMENT
  const selectedEnv = value.kind === "existing"
    ? environments.find((env) => env.id === value.id)
    : undefined
  const overwritten = wouldOverwriteVariable(selectedEnv, baseUrl)

  return (
    <div className="rounded-lg border border-border/40 bg-muted/20 px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label className="text-sm text-foreground shrink-0">
          Save {`{{${DEFAULT_BASE_URL_VARIABLE}}}`} to
        </Label>
        <Select
          value={selectedId}
          onValueChange={(next) =>
            onChange(
              next === NEW_ENVIRONMENT
                ? { kind: "new", name: value.kind === "new" ? value.name : "" }
                : { kind: "existing", id: next }
            )
          }
        >
          <SelectTrigger
            className="h-8 w-[240px] bg-background/50 border-border/40 text-xs"
            aria-label="Environment for the base URL"
            data-testid="import-environment-select"
          >
            <SelectValue placeholder="Choose an environment" />
          </SelectTrigger>
          <SelectContent className={`${themeClass} bg-popover/95 backdrop-blur-xl border-border/40`}>
            {environments.map((env) => (
              <SelectItem key={env.id} value={env.id} className="text-xs">
                {env.name}
                {env.id === activeEnvironmentId ? " · active" : ""}
              </SelectItem>
            ))}
            {environments.length > 0 && <SelectSeparator />}
            <SelectItem value={NEW_ENVIRONMENT} className="text-xs">
              <span className="flex items-center gap-1.5">
                <Plus className="h-3 w-3" />
                New environment…
              </span>
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {value.kind === "new" && (
        <Input
          value={value.name}
          onChange={(e) => onChange({ kind: "new", name: e.target.value })}
          placeholder="Environment name"
          aria-label="New environment name"
          className="h-8 text-[13px] bg-background/50 border-border/40"
        />
      )}

      <p className="text-[11px] text-muted-foreground/60 leading-snug">
        {value.kind === "new"
          ? "Created on import, linked to the collection, and made active."
          : overwritten
            ? `⚠ This environment already has {{${DEFAULT_BASE_URL_VARIABLE}}} = ${overwritten}. Importing here replaces it — pick "New environment" if that belongs to a different API.`
            : "The collection is linked to this environment and it is activated on import."}
      </p>
    </div>
  )
}
