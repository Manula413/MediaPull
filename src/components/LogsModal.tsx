import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { Button } from './ui/button';
import { Trash2, Download } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';

interface LogsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
}
const DEBUG_LOGS =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_DEBUG_LOGS === 'true');
const debugLog = (...args: unknown[]) => {
  if (DEBUG_LOGS) {
    // eslint-disable-next-line no-console
    console.log(...args);
  }
};

export function LogsModal({ open, onOpenChange }: LogsModalProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const MAX_LOGS = 1000; // Limit to prevent memory issues

  // Listen for log events - always listen, not just when open
  useEffect(() => {
    debugLog('🎧 [LogsModal] Setting up app-log listener');
    
    const setupListener = async () => {
      const unlisten = await listen<string>('app-log', (event) => {
        const logLine = event.payload;
        debugLog('📨 [LogsModal] Received app-log event:', logLine);
        
        // Parse log line - format: "[timestamp] LEVEL message"
        const match = logLine.match(/^\[([\d\-T:\.Z]+)\]\s+(\w+)\s+(.+)$/);
        
        if (match) {
          const [, timestamp, level, message] = match;
          setLogs(prev => {
            const newLogs = [...prev, { timestamp, level, message }];
            // Keep only last MAX_LOGS entries to prevent memory issues
            return newLogs.slice(-MAX_LOGS);
          });
        } else {
          // Fallback if format doesn't match
          setLogs(prev => {
            const newLogs = [...prev, { 
              timestamp: new Date().toISOString(), 
              level: 'INFO', 
              message: logLine 
            }];
            return newLogs.slice(-MAX_LOGS);
          });
        }
      });

      return unlisten;
    };

    const unlistenPromise = setupListener();

    return () => {
      debugLog('🧹 [LogsModal] Cleaning up app-log listener');
      unlistenPromise.then(fn => fn());
    };
  }, []); // Empty deps - setup once

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  const getLevelColor = (level: string) => {
    switch (level.toUpperCase()) {
      case 'ERROR':
        return 'text-red-500';
      case 'WARN':
        return 'text-yellow-500';
      case 'INFO':
        return 'text-blue-500';
      case 'DEBUG':
        return 'text-gray-500';
      default:
        return 'text-foreground';
    }
  };

  const getLevelEmoji = (level: string) => {
    switch (level.toUpperCase()) {
      case 'ERROR':
        return '❌';
      case 'WARN':
        return '⚠️';
      case 'INFO':
        return 'ℹ️';
      case 'DEBUG':
        return '🔍';
      default:
        return '📝';
    }
  };

  const handleClearLogs = () => {
    setLogs([]);
  };

  const handleExportLogs = async () => {
    try {
      // Format logs as strings: [timestamp] LEVEL: message
      const logLines = logs.map(log => 
        `[${log.timestamp}] ${log.level}: ${log.message}`
      );
      
      // Call backend to save file with date in filename
      await invoke<string>('export_logs', { logs: logLines });
    } catch (error) {
      console.error('Failed to export logs:', error);
      // Fallback to browser download if Tauri command fails
      const logText = logs.map(log => 
        `[${log.timestamp}] ${log.level}: ${log.message}`
      ).join('\n');
      
      const blob = new Blob([logText], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      // Format date as YYYY-MM-DD for filename
      const dateStr = new Date().toISOString().split('T')[0];
      a.download = `mediapull-logs-${dateStr}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[800px] h-[600px] flex flex-col">
        <DialogHeader>
          <DialogTitle>Application Logs</DialogTitle>
          <DialogDescription>
            Real-time logs from the application backend
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {logs.length} log {logs.length === 1 ? 'entry' : 'entries'}
              </span>
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="rounded"
                />
                Auto-scroll
              </label>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleExportLogs} variant="outline" size="sm" disabled={logs.length === 0}>
                <Download className="h-4 w-4 mr-1" />
                Export
              </Button>
              <Button onClick={handleClearLogs} variant="outline" size="sm" disabled={logs.length === 0}>
                <Trash2 className="h-4 w-4 mr-1" />
                Clear
              </Button>
            </div>
          </div>

          <div className="flex-1 bg-muted/30 rounded-md p-4 overflow-y-auto font-mono text-xs">
            {logs.length === 0 ? (
              <div className="text-center text-muted-foreground py-8">
                No logs yet. Logs will appear here as actions occur.
              </div>
            ) : (
              <div className="space-y-1">
                {logs.map((log, index) => (
                  <div key={index} className="flex gap-2 hover:bg-muted/50 px-1 rounded">
                    <span className="text-muted-foreground shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                    <span className={`shrink-0 ${getLevelColor(log.level)}`}>
                      {getLevelEmoji(log.level)} {log.level}
                    </span>
                    <span className="break-all">{log.message}</span>
                  </div>
                ))}
                <div ref={logsEndRef} />
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
