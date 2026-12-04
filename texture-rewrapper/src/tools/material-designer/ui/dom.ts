import { createIcons, icons } from 'lucide';

export function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function refreshIcons(root?: HTMLElement | Document): void {
  try {
    createIcons({
      icons,
      attrs: {
        'stroke-width': '1.75',
      },
      root: root ?? document,
    });
  } catch {
    // Fallback gracefully if an icon name is absent
  }
}

let toastContainer: HTMLElement | null = null;

export function showToast(
  message: string,
  kind: 'info' | 'success' | 'warning' | 'error' = 'info',
  durationMs = 3400
): void {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className =
      'fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm pointer-events-none';
    document.body.appendChild(toastContainer);
  }

  const borderColor =
    kind === 'error'
      ? 'border-[#E05A4F]'
      : kind === 'warning'
        ? 'border-[#E6A23A]'
        : kind === 'success'
          ? 'border-[#58B87C]'
          : 'border-[#46443C]';

  const label =
    kind === 'error'
      ? 'Error'
      : kind === 'warning'
        ? 'Notice'
        : kind === 'success'
          ? 'Done'
          : 'Info';

  const labelColor =
    kind === 'error'
      ? 'text-[#E05A4F]'
      : kind === 'warning'
        ? 'text-[#E6A23A]'
        : kind === 'success'
          ? 'text-[#58B87C]'
          : 'text-[#9B9A91]';

  const el = document.createElement('div');
  el.className = `pointer-events-auto bg-[#181815] border ${borderColor} text-[#F2F0E9] px-3.5 py-2.5 rounded text-xs shadow-lg flex items-start gap-2.5 transition-opacity duration-200`;
  el.innerHTML = `
    <span class="font-semibold ${labelColor} shrink-0">${escapeHtml(label)}</span>
    <span class="leading-relaxed text-[#F2F0E9]">${escapeHtml(message)}</span>
  `;

  toastContainer.appendChild(el);

  window.setTimeout(() => {
    el.style.opacity = '0';
    window.setTimeout(() => el.remove(), 220);
  }, durationMs);
}

export function formatInt(n: number): string {
  return Math.round(n).toLocaleString();
}
