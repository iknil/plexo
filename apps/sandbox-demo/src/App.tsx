import { useState, useEffect } from 'react';
import { Sandbox } from '@plexo/sandbox';
import { Button } from './components/ui/button';
import { Textarea } from './components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { ScrollArea } from './components/ui/scroll-area';

type CurrentWin = typeof window & {
  sneakyVars: string;
  count: string;
};

// Example scripts demonstrating various sandbox capabilities and side-effects
const defaultScripts = {
  domInjection: `// Injecting a style tag that makes the container background red
const style = document.createElement('style');
style.textContent = '#sandbox-container { background-color: rgba(255, 0, 0, 0.1) !important; transition: background 0.5s ease; }';
document.head.appendChild(style);

const div = document.createElement('div');
div.innerHTML = '<h3 style="color: red; padding: 20px; border: 2px dashed red; text-align: center;">Injected by Sandbox!</h3>';
const container = document.getElementById('sandbox-container') || document.body;
container.appendChild(div);

console.log('Appended elements to the visual container from within sandbox.');`,

  eventPollution: `// Registering an intrusive global event listener
window.count = 0;
window.addEventListener('resize', () => {
  window.count++;
  console.log('Sandbox recorded resize event:', count);
});
console.log('Resize event listener registered on Sandbox Window!');`,

  globalVariables: `// Attempting to pollute the global variable space
window.sneakyVars = 'Sandbox secrets';
console.log('window.sneakyVars set inside sandbox to:', window.sneakyVars);`,
};

function App() {
  const [sandbox, setSandbox] = useState<Sandbox | null>(null);
  const [code, setCode] = useState<string>(defaultScripts.domInjection);
  const [logs, setLogs] = useState<string[]>([]);

  // Track host-level metrics for visual comparison
  const [hostMetrics, setHostMetrics] = useState({
    resizeEventCount: 0,
    hasSneakyVar: false,
    sandboxSneakyVar: 'undefined',
    sandboxCount: 'undefined',
  });

  // Track host resize physically
  useEffect(() => {
    const handleResize = () => {
      setHostMetrics((prev) => ({ ...prev, resizeEventCount: prev.resizeEventCount + 1 }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Polling to check sandbox vs host variables
  useEffect(() => {
    const interval = setInterval(() => {
      setHostMetrics((prev) => ({
        ...prev,
        hasSneakyVar: 'sneakyVars' in window,
        // safely extract sandbox var if initialized
        sandboxSneakyVar:
          sandbox && sandbox.raw ? String((sandbox.raw.win as CurrentWin).sneakyVars ?? 'undefined') : 'undefined',
        sandboxCount:
          sandbox && sandbox.raw ? String((sandbox.raw.win as CurrentWin).count ?? 'undefined') : 'undefined',
      }));
    }, 1000);
    return () => clearInterval(interval);
  }, [sandbox]);

  // To intercept console.logs from the iframe for demonstration
  useEffect(() => {
    const originalLog = console.log;
    console.log = (...args) => {
      setLogs((prev) => [...prev, args.join(' ')]);
      originalLog(...args);
    };
    return () => {
      console.log = originalLog;
    };
  }, []);

  const handleCreateSandbox = async () => {
    if (sandbox) return;
    try {
      const newSandbox = new Sandbox();
      await newSandbox.init();
      setSandbox(newSandbox);
      console.log('Sandbox initialized successfully. ID:', newSandbox.id);
    } catch (e) {
      console.log('Failed to initialize sandbox', e);
    }
  };

  const handleDestroySandbox = async () => {
    if (!sandbox) return;
    await sandbox.destroy();
    setSandbox(null);
    console.log('Sandbox destroyed, side-effects cleaned up.');
  };

  const handleExecute = () => {
    if (!sandbox) {
      console.log('Please create the sandbox first!');
      return;
    }
    try {
      sandbox.eval(code);
      console.log('Code executed.');
    } catch (e: unknown) {
      console.log('Execution error:', e instanceof Error ? e.message : String(e));
    }
  };

  const handleClearLogs = () => setLogs([]);

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-50 p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-white mb-2">Plexo Sandbox Engine</h1>
            <p className="text-neutral-400">Interactive demonstration of iframe-based microfrontend isolation.</p>
          </div>
          <div className="flex gap-4">
            <Button
              variant={sandbox ? 'outline' : 'default'}
              className={!sandbox ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'text-neutral-300 border-neutral-700'}
              onClick={handleCreateSandbox}
              disabled={!!sandbox}
            >
              Initialize Sandbox
            </Button>
            <Button variant="destructive" onClick={handleDestroySandbox} disabled={!sandbox}>
              Destroy Sandbox
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:h-[calc(100vh-12rem)]">
          {/* Left Column: Code Editor & Console */}
          <div className="flex flex-col gap-6 h-full min-h-[600px]">
            <Card className="bg-neutral-900 border-neutral-800 text-neutral-100 flex flex-col">
              <CardHeader>
                <CardTitle>Execution Environment</CardTitle>
                <CardDescription className="text-neutral-400">
                  Write JavaScript code to be evaluated inside the isolated execution context.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 flex-1">
                <div className="flex gap-2 pb-2 overflow-x-auto">
                  <Button variant="secondary" size="sm" onClick={() => setCode(defaultScripts.domInjection)}>
                    DOM Injection
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setCode(defaultScripts.eventPollution)}>
                    Event Pollution
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setCode(defaultScripts.globalVariables)}>
                    Global Vars
                  </Button>
                </div>
                <Textarea
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="font-mono text-sm bg-neutral-950 border-neutral-800 rounded-md min-h-[200px] flex-1 resize-none text-green-400"
                  spellCheck={false}
                />
                <Button
                  onClick={handleExecute}
                  disabled={!sandbox}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Eval Code Execution
                </Button>
              </CardContent>
            </Card>

            {/* Console Output & Status (Bottom Left) */}
            <Card className="bg-neutral-900 border-neutral-800 text-neutral-100 flex flex-col flex-1 overflow-hidden min-h-[400px]">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle>Console Output</CardTitle>
                  <CardDescription className="text-neutral-400">Live logs from the main window</CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearLogs}
                  className="text-neutral-400 hover:text-white"
                >
                  Clear
                </Button>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col overflow-hidden pb-4">
                <ScrollArea className="flex-1 rounded-md border border-neutral-800 bg-neutral-950 p-4">
                  {logs.length === 0 ? (
                    <span className="text-neutral-600 text-sm italic">No logs yet...</span>
                  ) : (
                    <div className="space-y-2">
                      {logs.map((log, i) => (
                        <div key={i} className="text-sm font-mono border-b border-neutral-900 pb-1">
                          <span className="text-neutral-500 mr-2">[{new Date().toLocaleTimeString()}]</span>
                          <span className="text-neutral-300">{log}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>

                <div className="mt-6 flex flex-col gap-3">
                  <div className="p-4 rounded-md border border-neutral-800 bg-neutral-950">
                    <h3 className="text-sm font-semibold mb-3 text-neutral-400 border-b border-neutral-800 pb-2">
                      Global Variable Isolation
                    </h3>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-neutral-500 block mb-1">Host `window.sneakyVars`:</span>
                        <span className={`font-mono ${hostMetrics.hasSneakyVar ? 'text-red-500' : 'text-emerald-500'}`}>
                          {hostMetrics.hasSneakyVar ? String((window as CurrentWin).sneakyVars) : 'undefined'}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block mb-1">Sandbox `window.sneakyVars`:</span>
                        <span className="font-mono text-yellow-500">{hostMetrics.sandboxSneakyVar}</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-md border border-neutral-800 bg-neutral-950">
                    <h3 className="text-sm font-semibold mb-3 text-neutral-400 border-b border-neutral-800 pb-2">
                      Event Listener Isolation (Resize)
                    </h3>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-neutral-500 block mb-1">Host Resize Events:</span>
                        <span className="font-mono text-blue-400">{hostMetrics.resizeEventCount} captured</span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block mb-1">Sandbox Event Status:</span>
                        <span className={`text-xs ${sandbox ? 'text-emerald-400' : 'text-neutral-500'}`}>
                          {hostMetrics.sandboxCount !== 'undefined'
                            ? hostMetrics.sandboxCount + ' captured'
                            : 'Sandbox inactive'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Sandbox Visual Effect */}
          <Card className="bg-neutral-900 border-neutral-800 text-neutral-100 flex flex-col h-full min-h-[600px]">
            <CardHeader>
              <CardTitle>Sandbox Visual Effect</CardTitle>
              <CardDescription className="text-neutral-400">
                Container for mounting sub-applications and rendering Sandbox UI elements.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1 overflow-hidden p-6 pt-0">
              <div
                id="sandbox-container"
                className="w-full h-full border-2 border-dashed border-neutral-700/50 rounded-lg bg-neutral-950/30 overflow-auto relative flex flex-col z-0"
              >
                {/* Visual DOM injections will appear here */}
                <div className="absolute inset-0 flex items-center justify-center opacity-10 pointer-events-none select-none -z-10">
                  <span className="text-4xl font-black tracking-[0.2em] transform -rotate-12 text-white">
                    SANDBOX VIEWPORT
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default App;
