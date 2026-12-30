import { type Language, t } from '@/utils/i18n';
import { getQuickActionLabel, getQuickActionPrompt } from './quick-actions';
import type { WidgetTheme } from './theme-config';
import type { WidgetConfig } from './widget-config';

/** False = the hotel asks for nothing, so the chat opens straight away. */
export function collectsDetails(config: WidgetConfig): boolean {
  return config.showName || config.showEmail || config.showPhone;
}

/**
 * Name of a guest who gave none, e.g. "אורח 4821" / "Guest 4821". The messenger,
 * apartments-api and embeddings-encoder recognise this exact shape and replace it
 * once the guest gives a real name: keep all four in step.
 */
export function generateGuestName(lang: Language): string {
  const number = 1000 + Math.floor(Math.random() * 9000);
  return `${lang === 'HE' ? 'אורח' : 'Guest'} ${number}`;
}

/**
 * The first message of the chat: the hotel's own text, else the theme's greeting
 * by name, else a greeting without a name.
 */
export function getOpeningMessage(
  config: WidgetConfig,
  theme: WidgetTheme,
  lang: Language,
  guestName: string
): { text: string; direction: 'ltr' | 'rtl' } {
  const ownText = config.openingMessage?.[lang];
  if (!ownText && guestName) return theme.welcomeMessage(guestName);
  return {
    // Bubbles render Markdown, where a line break needs two trailing spaces
    text: (ownText ?? t(lang, 'defaultOpening')).replace(/\n/g, '  \n'),
    direction: lang === 'HE' ? 'rtl' : 'ltr',
  };
}

export interface OpeningReply {
  label: string;
  /** What is sent as the guest's message */
  text: string;
}

/** The hotel's own buttons in this language. */
function ownReplies(config: WidgetConfig, lang: Language): OpeningReply[] {
  return config.quickReplies
    .map((reply) => reply[lang])
    .filter((text): text is string => !!text)
    .map((text) => ({ label: text, text }));
}

/** The fixed quick actions sit on the details screen, unless the hotel wrote its own buttons. */
export function showsQuickActionsOnWelcome(config: WidgetConfig, lang: Language): boolean {
  return config.quickActionsEnabled && ownReplies(config, lang).length === 0;
}

/** Buttons under the opening message. */
export function getOpeningReplies(config: WidgetConfig, lang: Language): OpeningReply[] {
  const own = ownReplies(config, lang);
  if (own.length > 0) return own;
  if (collectsDetails(config) || !config.quickActionsEnabled) return [];
  return config.enabledQuickActions.map((id) => ({
    label: getQuickActionLabel(id, lang),
    text: getQuickActionPrompt(id, lang),
  }));
}

/** The name typed in a booking form, or '' when the form has none. */
export function nameFromForm(formData: Record<string, string | boolean>): string {
  return [formData.firstName, formData.lastName]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .map((part) => part.trim())
    .join(' ');
}
