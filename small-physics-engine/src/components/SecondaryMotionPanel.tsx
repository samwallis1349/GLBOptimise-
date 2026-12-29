import { useEffect, useRef, useState } from 'react';
import { ViewportCommands } from '../types/workbench';

/** Holds the Secondary Motion panel, which is plain DOM shared with the Character Equipment Animator. */
export function SecondaryMotionPanel({
  commandsRef,
}: {
  commandsRef: React.MutableRefObject<ViewportCommands | null>;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let gone = false;
    let panel: HTMLElement | null = null;
    commandsRef.current
      ?.openSecondaryMotion()
      .then((root) => {
        if (gone) return;
        panel = root;
        host.current?.append(root);
        setState('ready');
      })
      .catch(() => !gone && setState('failed'));
    return () => {
      gone = true;
      panel?.remove();
    };
  }, [commandsRef]);

  return (
    <div ref={host} className="sm-workbench">
      {state === 'loading' && <p className="text-xs text-slate-400">Loading Secondary Motion…</p>}
      {state === 'failed' && (
        <p className="text-xs text-red-300">Secondary Motion could not be loaded. Check your connection and reopen this step.</p>
      )}
    </div>
  );
}
