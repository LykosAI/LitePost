import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { FolderPlus, Download, Upload } from "lucide-react"
import { useCollectionStore } from "@/store/collections"
import { Collection, SavedRequest, Tab } from "@/types"
import { useEnvironmentStore } from "@/store/environments"
import { getRequestNameFromUrl } from "@/utils/url"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useState, forwardRef, useRef } from "react"
import { toast } from "sonner"
import { useThemeClass } from "@/hooks/useThemeClass"
import { importFromOpenapi } from '@/utils/collection-converter'
import { authSummary } from '@/utils/collectionAuth'
import { ImportEnvironmentTarget } from './openapiImportShared'
import { CollectionCard } from "./collections/CollectionCard"
import { savedRequestToTab } from "./collections/collectionUtils"
import { useResizablePanel } from "@/hooks/useResizablePanel"
import { OpenapiUrlImportModal } from "./OpenapiUrlImportModal"
import { OpenapiImportModal } from "./OpenapiImportModal"

interface CollectionsPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentRequest?: Tab
  onRequestSelect: (request: Tab) => void
}

export const CollectionsPanel = forwardRef<HTMLDivElement, CollectionsPanelProps>(
  ({ open, onOpenChange, currentRequest, onRequestSelect }, _ref) => {
    const {
      collections,
      addCollection,
      updateCollection,
      deleteCollection,
      addRequest,
      deleteRequest,
      exportCollections,
      exportToPostman,
      importCollections,
      importFromPostman,
    } = useCollectionStore()

    const { environments, activeEnvironmentId, setActiveEnvironment, addEnvironment, setVariableIn } =
      useEnvironmentStore()
    const [expandedCollections, setExpandedCollections] = useState<Set<string>>(new Set())
    // Collections imported this session open with their auth editor showing,
    // so a spec-derived OAuth config that still needs a client id is in view.
    const [freshlyImported, setFreshlyImported] = useState<Set<string>>(new Set())
    const [openapiUrlModalOpen, setOpenapiUrlModalOpen] = useState(false)
    const [openapiRawModalOpen, setOpenapiRawModalOpen] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const themeClass = useThemeClass()
    // Wide enough for the two-column OAuth editor inside a collection card.
    const { width, isDragging, setIsDragging } = useResizablePanel(760, 520, 0.9, "litepost:collectionsPanelWidth")
    const shouldLogImportErrors =
      typeof import.meta !== "undefined" &&
      Boolean(import.meta.env?.DEV) &&
      import.meta.env?.MODE !== "test"

    const toggleCollection = (id: string) => {
      setExpandedCollections(prev => {
        const next = new Set(prev)
        if (next.has(id)) {
          next.delete(id)
        } else {
          next.add(id)
        }
        return next
      })
    }

    const handleAddCollection = () => {
      addCollection("New Collection")
    }

    const handleSaveCurrentRequest = (collectionId: string) => {
      if (!currentRequest) return

      const { id, loading, response, isEditing, ...requestData } = currentRequest
      // Keep the tab's name (it may be user-set); fall back to a URL-derived one.
      const name = requestData.name?.trim() || getRequestNameFromUrl(requestData.url)
      addRequest(collectionId, { ...requestData, name })
      const collectionName = collections.find((c) => c.id === collectionId)?.name
      toast.success(`Saved "${name}"${collectionName ? ` to ${collectionName}` : ''}`)
    }

    const handleSelectRequest = (request: Tab) => {
      onRequestSelect(request)
      onOpenChange(false)
    }

    /**
     * Switch to the collection's environment before opening anything from it.
     * A collection written against `{{baseUrl}}` is meaningless without the
     * environment that defines it, and silently sending a dev request at prod
     * (or the reverse) is exactly the mistake worth designing out.
     */
    const activateCollectionEnvironment = (collection?: Collection) => {
      if (!collection?.environmentId) return
      if (collection.environmentId === activeEnvironmentId) return
      if (!environments.some((env) => env.id === collection.environmentId)) return
      setActiveEnvironment(collection.environmentId)
    }

    const handleSelectSavedRequest = (request: SavedRequest, collection?: Collection) => {
      activateCollectionEnvironment(collection)
      handleSelectRequest(savedRequestToTab(request, collection))
    }

    const handleRestoreAllRequests = (collectionId: string) => {
      const targetCollection = collections.find((collection) => collection.id === collectionId)
      if (!targetCollection) return
      activateCollectionEnvironment(targetCollection)
      targetCollection.requests.forEach((request) => {
        onRequestSelect(savedRequestToTab(request, targetCollection))
      })
      onOpenChange(false)
    }

    const downloadJson = (content: string, fileName: string) => {
      const blob = new Blob([content], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success(`Exported ${fileName}`)
    }

    const handleExport = () => {
      downloadJson(exportCollections(), 'litepost-collections.json')
    }

    const handleExportPostman = () => {
      downloadJson(exportToPostman(), 'postman-collections.json')
    }

    const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      if (!file) return

      const reader = new FileReader()
      reader.onload = (e) => {
        try {
          const collections = JSON.parse(e.target?.result as string)
          importCollections(collections)
          toast.success('Collections imported successfully')
        } catch (error) {
          if (shouldLogImportErrors) {
            console.error('Failed to import collections:', error)
          }
          toast.error('Failed to import collections')
        }
      }
      reader.readAsText(file)
      event.target.value = ''
    }

    const handleImportPostmanClick = () => {
      if (fileInputRef.current) {
        const originalOnChange = fileInputRef.current.onchange
        fileInputRef.current.onchange = (event) => {
          const file = (event.target as HTMLInputElement).files?.[0]
          if (!file) return

          const reader = new FileReader()
          reader.onload = (e) => {
            try {
              importFromPostman(e.target?.result as string)
              toast.success('Postman collections imported successfully')
            } catch (error) {
              if (shouldLogImportErrors) {
                console.error('Failed to import Postman collections:', error)
              }
              toast.error(
                error instanceof Error
                  ? error.message
                  : 'Invalid Postman collection format'
              )
            }
          }
          reader.readAsText(file)
          if (event.target) {
            (event.target as HTMLInputElement).value = ''
          }
          fileInputRef.current!.onchange = originalOnChange
        }
        fileInputRef.current.click()
      }
    }

    /**
     * Shared by both OpenAPI modals — they differ only in how the document is
     * obtained (fetched vs pasted), not in what happens to it afterwards.
     *
     * Note the fetching lives in the URL modal and goes through the Rust
     * backend. This used to call the webview's fetch() directly, which fails on
     * any internal API server: a browser fetch enforces CORS, and an internal
     * host has no reason to send Access-Control-Allow-Origin for a desktop
     * app's origin.
     */
    const handleOpenapiImport = (
      apiDoc: unknown,
      baseUrl: string,
      baseUrlVariable?: string,
      environmentTarget?: ImportEnvironmentTarget
    ) => {
      try {
        const importedCollections = importFromOpenapi(apiDoc, baseUrl, { baseUrlVariable });
        const requestCount = importedCollections.reduce((sum, c) => sum + c.requests.length, 0);

        if (requestCount === 0) {
          toast.error("No operations found in that document — is it an OpenAPI spec?");
          return;
        }

        // Seed the variable so the collection works immediately, rather than
        // importing 19 requests that all point at an undefined {{baseUrl}}.
        // The dialog chose (or named) the environment, so nothing is left for
        // the user to go and set up afterwards.
        let environmentNote = "";
        let environmentId: string | undefined;
        if (baseUrlVariable && environmentTarget) {
          if (environmentTarget.kind === "new") {
            const name = environmentTarget.name.trim();
            environmentId = addEnvironment(name, { [baseUrlVariable]: baseUrl });
            environmentNote = ` · created environment "${name}"`;
          } else if (environments.some((env) => env.id === environmentTarget.id)) {
            environmentId = environmentTarget.id;
            setVariableIn(environmentId, baseUrlVariable, baseUrl);
            const envName = environments.find((env) => env.id === environmentId)?.name;
            environmentNote = ` · {{${baseUrlVariable}}} set in ${envName ?? "environment"}`;
          }
          if (environmentId && environmentId !== activeEnvironmentId) {
            setActiveEnvironment(environmentId);
          }
        } else if (baseUrlVariable) {
          environmentNote = ` — set {{${baseUrlVariable}}} in an environment to use it`;
        }

        const linked = environmentId
          ? importedCollections.map((collection) => ({ ...collection, environmentId }))
          : importedCollections;
        importCollections(linked);

        const ids = linked.map((collection) => collection.id);
        setExpandedCollections((prev) => new Set([...prev, ...ids]));
        setFreshlyImported((prev) => new Set([...prev, ...ids]));

        const seededAuth = linked.find((collection) => collection.auth && collection.auth.type !== "none")?.auth;
        const authNote = seededAuth
          ? ` · ${authSummary(seededAuth).split(" · ")[0]} pre-filled from the spec${
              seededAuth.type === "oauth2" ? " — add your client ID" : ""
            }`
          : "";

        setOpenapiUrlModalOpen(false);
        setOpenapiRawModalOpen(false);
        toast.success(
          `Imported ${requestCount} request${requestCount === 1 ? "" : "s"} from OpenAPI${environmentNote}${authNote}`
        );
      } catch (error) {
        if (shouldLogImportErrors) {
          console.error("Error importing OpenAPI:", error);
        }
        toast.error(error instanceof Error ? error.message : "Invalid OpenAPI format");
      }
    };

    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className={`${themeClass} w-full sm:max-w-none border-l border-border/30 bg-background/95 backdrop-blur-xl text-foreground [&_button>svg]:text-foreground [&_.close-button]:hover:bg-muted/60 ${isDragging ? "transition-none !duration-0" : ""}`}
          style={{ width: width ? `${width}px` : undefined }}
          side="right"
        >
          {/* Resize Handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize panel"
            className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-primary/20 active:bg-primary/30 z-50 transition-colors group"
            onMouseDown={(e) => { e.preventDefault(); setIsDragging(true); }}
          >
            <div className="absolute left-1 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-12 bg-border/50 group-hover:bg-primary/50 rounded-full transition-colors" />
          </div>
          <SheetHeader>
            <SheetTitle className="text-foreground">Collections</SheetTitle>
            <SheetDescription>
              Saved requests, grouped by API. Import an OpenAPI spec or a Postman
              collection here; {'{{variables}}'} such as the base URL live in Environments.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col h-[calc(100vh-5rem)]">
            <div className="flex flex-wrap items-center justify-end gap-2.5 py-4 mt-2">
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept=".json"
                onChange={handleImport}
                aria-label="Import Collections"
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 shadow-sm bg-background/40 hover:bg-secondary/60 transition-colors">
                    <Download className="h-4 w-4 mr-2" />
                    Import
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className={`${themeClass} bg-popover/95 backdrop-blur-xl border-border/40 shadow-xl`}>
                  <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                    LitePost Format
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleImportPostmanClick}>
                    Postman Format
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setOpenapiUrlModalOpen(true)}>
                    OpenAPI from URL
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setOpenapiRawModalOpen(true)}>
                    OpenAPI (paste JSON)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 shadow-sm bg-background/40 hover:bg-secondary/60 transition-colors">
                    <Upload className="h-4 w-4 mr-2" />
                    Export
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className={`${themeClass} bg-popover/95 backdrop-blur-xl border-border/40 shadow-xl`}>
                  <DropdownMenuItem onClick={handleExport}>
                    LitePost Format
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleExportPostman}>
                    Postman Format
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="default"
                size="sm"
                className="h-9 shadow-sm shadow-primary/20 transition-all font-medium"
                onClick={handleAddCollection}
              >
                <FolderPlus className="h-4 w-4 mr-2" />
                New Collection
              </Button>
            </div>
            <ScrollArea className="flex-1 pr-4">
              <div className="space-y-4">
                {collections.map((collection) => (
                  <CollectionCard
                    key={collection.id}
                    collection={collection}
                    currentRequest={currentRequest}
                    isExpanded={expandedCollections.has(collection.id)}
                    onToggle={toggleCollection}
                    onUpdateCollection={updateCollection}
                    onSaveCurrentRequest={handleSaveCurrentRequest}
                    onRestoreAllRequests={(targetCollection) =>
                      handleRestoreAllRequests(targetCollection.id)
                    }
                    onDeleteCollection={deleteCollection}
                    onSelectRequest={handleSelectSavedRequest}
                    onDeleteRequest={deleteRequest}
                    defaultAuthOpen={freshlyImported.has(collection.id)}
                  />
                ))}
              </div>
            </ScrollArea>
          </div>
        </SheetContent>

        <OpenapiUrlImportModal
          open={openapiUrlModalOpen}
          onOpenChange={setOpenapiUrlModalOpen}
          onImport={handleOpenapiImport}
        />
        <OpenapiImportModal
          open={openapiRawModalOpen}
          onOpenChange={setOpenapiRawModalOpen}
          onImport={handleOpenapiImport}
        />
      </Sheet >
    )
  }
)
CollectionsPanel.displayName = "CollectionsPanel" 
