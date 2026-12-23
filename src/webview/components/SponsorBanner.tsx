import { useState } from 'react';
import sponsorsData from '../../../assets/sponsors.json';
import { vscodeBridge } from '../bridge/vscodeApi';

export interface SponsorEntry {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  ctaLabel: string;
  url: string;
}

export interface SponsorBannerProps {
  placement?: 'home' | 'results';
  dismissed?: boolean;
  onDismiss?: () => void;
  onOpenExternal?: (url: string) => void;
}

const VALID_SPONSORS: readonly SponsorEntry[] = (sponsorsData as SponsorEntry[]).filter(
  (item) =>
    typeof item?.id === 'string' &&
    typeof item?.title === 'string' &&
    typeof item?.url === 'string' &&
    item.url.startsWith('https://')
);

export function SponsorBanner({
  placement = 'home',
  dismissed: controlledDismissed,
  onDismiss,
  onOpenExternal,
}: SponsorBannerProps) {
  const [localDismissed, setLocalDismissed] = useState(false);
  const dismissed = controlledDismissed ?? localDismissed;

  if (dismissed || VALID_SPONSORS.length === 0) {
    return null;
  }

  const index = placement === 'results' && VALID_SPONSORS.length > 1 ? 1 : 0;
  const entry = VALID_SPONSORS[index] ?? VALID_SPONSORS[0];
  if (!entry) {
    return null;
  }

  const handleOpen = () => {
    if (!entry.url.startsWith('https://')) {
      return;
    }
    if (onOpenExternal) {
      onOpenExternal(entry.url);
    } else {
      vscodeBridge.postMessage({
        type: 'OPEN_EXTERNAL_URL',
        payload: { url: entry.url },
      });
    }
  };

  return (
    <aside className="sponsor-banner" aria-label="Featured partner">
      <div className="sponsor-banner-left">
        <span className="sponsor-badge">{entry.badge}</span>
        <strong className="sponsor-title">{entry.title}</strong>
        <span className="sponsor-subtitle">{entry.subtitle}</span>
      </div>
      <div className="sponsor-banner-actions">
        <button type="button" className="btn-secondary btn-sm" onClick={handleOpen}>
          {entry.ctaLabel}
        </button>
        <button
          type="button"
          className="sponsor-dismiss"
          aria-label="Dismiss sponsor banner"
          title="Dismiss"
          onClick={() => {
            setLocalDismissed(true);
            onDismiss?.();
          }}
        >
          ×
        </button>
      </div>
    </aside>
  );
}
