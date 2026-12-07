/** A command or value to copy. */
import { useState } from 'react';
import { Button } from './button.tsx';
import { useToast } from './toast.tsx';

export function Copyable({ title, value }: { title: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Copying is blocked by the browser. Select the text and copy it.', 'danger');
    }
  };

  return (
    <div className="ds-code">
      <div className="ds-code-head">
        <span className="ds-code-title">{title}</span>
        <Button
          variant="ghost"
          small
          className="ds-code-copy"
          icon={copied ? 'check' : 'copy'}
          onClick={copy}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre>
        {/* Focusable, so a long command can be scrolled with the keyboard. */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls sideways */}
        <code className="st-code" tabIndex={0}>
          {value}
        </code>
      </pre>
    </div>
  );
}
