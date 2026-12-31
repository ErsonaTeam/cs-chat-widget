'use client';

import { type ReactNode } from 'react';
import Image from 'next/image';
import DefaultIcon from './DefaultIcon';
import type { WidgetTheme } from '@/config/theme-config';
import type { Language } from '@/utils/i18n';

interface ChatHeaderProps {
  theme: WidgetTheme;
  hotelName: string | null;
  logoUrl: string | null;
  lang: Language;
  onReset?: () => void;
  /** Slot for the LanguageSelector (placed opposite the title/logo block) */
  rightSlot?: ReactNode;
  /** See CLOSE_BUTTON_SPACE */
  closeButtonSpace?: boolean;
}

/**
 * On phones the hotel page's own close button floats over the top right corner of the
 * embedded chat. The screen's width tells a phone apart: the desktop panel is as narrow.
 */
export const CLOSE_BUTTON_SPACE = '[@media(max-device-width:640px)]:pr-14';

export default function ChatHeader({
  theme,
  hotelName,
  logoUrl,
  lang,
  onReset,
  rightSlot,
  closeButtonSpace = false,
}: ChatHeaderProps) {
  const effectiveLogo = logoUrl ?? theme.logoUrl;
  const title = hotelName ?? theme.text[lang].headerTitle;

  return (
    <header
      className={`flex items-center justify-between px-4 py-3 border-b border-border bg-surface ${
        closeButtonSpace ? CLOSE_BUTTON_SPACE : ''
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {effectiveLogo ? (
          <Image
            src={effectiveLogo}
            alt=""
            width={theme.logoSize.width}
            height={theme.logoSize.height}
            className="rounded-md object-contain shrink-0"
          />
        ) : (
          <div className="shrink-0 w-7 h-7 rounded-full bg-primary text-surface flex items-center justify-center">
            <DefaultIcon size={16} />
          </div>
        )}
        <span dir="auto" className="text-sm font-semibold text-text leading-tight line-clamp-2">
          {title}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {rightSlot}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-text/60 hover:text-text px-2 py-1 rounded-md hover:bg-text/5"
          >
            {theme.text[lang].resetButton}
          </button>
        )}
      </div>
    </header>
  );
}
