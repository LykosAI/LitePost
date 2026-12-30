import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCollectionStore } from "@/store/collections"
import { useThemeClass } from "@/hooks/useThemeClass"
import { AuthConfig, Collection } from "@/types"
import { authSummary, cloneAuthForReuse } from "@/utils/collectionAuth"
import { Copy } from "lucide-react"
import { toast } from "sonner"

interface AuthCopyMenuProps {
  onCopy: (auth: AuthConfig) => void
  /** Left out of the list — you cannot usefully copy a collection onto itself. */
  excludeCollectionId?: string
}

/** A second line under each source so two OAuth apps can be told apart. */
function authDetail(auth: AuthConfig): string | null {
  switch (auth.type) {
    case "oauth2":
      return auth.oauth2?.clientId ? `client ${auth.oauth2.clientId}` : null
    case "api-key":
      return auth.key || null
    case "basic":
      return auth.username || null
    default:
      return null
  }
}

/**
 * Pull the auth config of another collection into this editor.
 *
 * Several collections often sit behind one OAuth app — the same tenant, the
 * same client id, the same scope pattern. Before this the only way to reuse
 * that was to retype it field by field.
 */
export function AuthCopyMenu({ onCopy, excludeCollectionId }: AuthCopyMenuProps) {
  const themeClass = useThemeClass()
  const { collections } = useCollectionStore()

  const sources = (Array.isArray(collections) ? collections : []).filter(
    (collection): collection is Collection & { auth: AuthConfig } =>
      collection.id !== excludeCollectionId &&
      !!collection.auth &&
      collection.auth.type !== "none"
  )

  if (sources.length === 0) return null

  const copyFrom = (collection: Collection & { auth: AuthConfig }) => {
    onCopy(cloneAuthForReuse(collection.auth))
    const droppedToken = collection.auth.type === "oauth2" && !!collection.auth.oauth2?.accessToken
    toast.success(
      `Copied ${authSummary(collection.auth).split(" · ")[0]} from ${collection.name}` +
        (droppedToken ? " — get a new token to use it" : "")
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 border-border/40 bg-secondary/40 text-muted-foreground hover:text-foreground"
          aria-label="Copy auth from another collection"
        >
          <Copy className="h-3.5 w-3.5 mr-1.5" />
          Copy from…
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={`${themeClass} min-w-[260px] bg-popover/95 backdrop-blur-xl border-border/40 shadow-xl`}
      >
        <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
          Collections with auth configured
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {sources.map((collection) => {
          const detail = authDetail(collection.auth)
          return (
            <DropdownMenuItem
              key={collection.id}
              onClick={() => copyFrom(collection)}
              className="flex flex-col items-start gap-0.5"
            >
              <span className="text-sm">{collection.name}</span>
              <span className="text-[11px] text-muted-foreground font-mono truncate max-w-[320px]">
                {authSummary(collection.auth).split(" · ")[0]}
                {detail ? ` · ${detail}` : ""}
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
