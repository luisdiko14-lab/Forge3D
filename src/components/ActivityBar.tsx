import { IconCube, IconFiles, IconPuzzle, IconSearch, IconSettings, IconSparkle } from "@/components/icons";

export type ActivityView = "explorer" | "search" | "modeler" | "marketplace" | "extensions" | "assistant";

interface ActivityBarProps {
  active: ActivityView;
  onSelect: (view: ActivityView) => void;
  onOpenSettings: () => void;
}

const items: { id: ActivityView; label: string; Icon: typeof IconFiles }[] = [
  { id: "explorer", label: "Explorer", Icon: IconFiles },
  { id: "search", label: "Search", Icon: IconSearch },
  { id: "modeler", label: "3D Modeler", Icon: IconCube },
  { id: "marketplace", label: "Asset Marketplace", Icon: IconCube },
  { id: "extensions", label: "Extensions & SDKs", Icon: IconPuzzle },
  { id: "assistant", label: "AI Assistant", Icon: IconSparkle },
];

export function ActivityBar({ active, onSelect, onOpenSettings }: ActivityBarProps) {
  return (
    <nav className="flex h-full w-12 shrink-0 flex-col items-center justify-between border-r border-studio-border bg-[#0d0f16]/80 py-2">
      <div className="flex flex-col items-center gap-1">
        {items.map(({ id, label, Icon }) => (
          <button
            key={id}
            title={label}
            aria-label={label}
            onClick={() => onSelect(id)}
            className={`relative flex h-10 w-10 items-center justify-center rounded-md text-studio-textDim transition-colors hover:text-studio-text ${
              active === id ? "text-studio-text" : ""
            }`}
          >
            {active === id && (
              <span className="absolute left-0 h-5 w-[2px] rounded-full bg-studio-accent" />
            )}
            <Icon className="h-5 w-5" />
          </button>
        ))}
      </div>
      <button
        title="Settings"
        aria-label="Settings"
        onClick={onOpenSettings}
        className="flex h-10 w-10 items-center justify-center rounded-md text-studio-textDim transition-colors hover:text-studio-text"
      >
        <IconSettings className="h-5 w-5" />
      </button>
    </nav>
  );
}
