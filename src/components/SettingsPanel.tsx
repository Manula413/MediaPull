import { Button } from './ui/button';
import { Card } from './ui/card';
import { FolderOpen, Settings as SettingsIcon } from 'lucide-react';
import type { Settings } from '@/types';

interface SettingsPanelProps {
  settings: Settings | null;
  onSelectFolder: () => void;
}

export function SettingsPanel({ settings, onSelectFolder }: SettingsPanelProps) {
  if (!settings) return null;

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-4">
        <SettingsIcon className="h-5 w-5" />
        <h2 className="text-lg font-semibold">Settings</h2>
      </div>
      
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <label className="text-sm font-medium mb-1 block">
              Download Location
            </label>
            <p className="text-sm text-muted-foreground truncate">
              {settings.downloadLocation}
            </p>
          </div>
          <Button
            onClick={onSelectFolder}
            variant="outline"
            size="sm"
            className="flex-shrink-0"
          >
            <FolderOpen className="h-4 w-4 mr-2" />
            Change Folder
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-muted-foreground">Default Quality:</span>
            <span className="ml-2 font-medium">{settings.defaultQuality}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Default Format:</span>
            <span className="ml-2 font-medium">{settings.defaultFormat}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}
