/**
 * Download and clipboard output with sandboxed-iframe fallback.
 *
 * Google Sites embeds iframes without the `allow-downloads` attribute, so
 * programmatic file downloads are silently blocked. We detect this via
 * `window !== window.top` and surface the note immediately.
 *
 * Returns { download, copyToClipboard } functions bound to the provided text.
 */

const isEmbedded = window !== window.top;

/**
 * @param {string} text - redacted text to export
 * @param {string} filename - e.g. "redacted-2026-01-15.txt"
 * @param {HTMLElement} noteEl - element to show contextual messages in
 * @returns {{ download: () => void, copyToClipboard: () => Promise<boolean> }}
 */
export function prepare(text, filename, noteEl) {
  if (isEmbedded) {
    noteEl.textContent =
      'File downloads may be blocked in this embedded view. ' +
      'Use "Copy to clipboard" below, or open the tool in a new tab to download.';
  }

  function download() {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url  = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href     = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setTimeout(() => URL.revokeObjectURL(url), 100);

    if (isEmbedded) {
      // Download likely silently failed; surface the note (already shown above
      // via prepare(), but reinforce in case the user clicked Download first).
      noteEl.textContent =
        'Download may be blocked here. Use "Copy to clipboard" instead, ' +
        'or open the standalone tool to download.';
    }
  }

  async function copyToClipboard() {
    // Primary: Clipboard API (works in most browsers including Google Sites embeds)
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        noteEl.textContent = 'Copied to clipboard.';
        return true;
      } catch (_) {
        // Fall through to execCommand
      }
    }

    // Fallback: deprecated execCommand (still widely supported as of 2026)
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-999px;left:-999px;opacity:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) {
        noteEl.textContent = 'Copied to clipboard.';
        return true;
      }
    } catch (_) {}

    noteEl.textContent = 'Could not copy automatically. Please select the text above and copy manually.';
    return false;
  }

  return { download, copyToClipboard };
}
