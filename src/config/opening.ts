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

export function isGeneratedGuestName(name: string): boolean {
  return /^(?:אורח|Guest) \d{4}$/.test(name);
}

/** Direction of a text the hotel wrote: Hebrew when it has any, wherever it starts. */
export function hotelTextDirection(text: string): 'ltr' | 'rtl' {
  return /[\u0590-\u05FF]/.test(text) ? 'rtl' : 'ltr';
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
  const text = ownText ?? t(lang, 'defaultOpening');
  return {
    // Bubbles render Markdown, where a line break needs two trailing spaces
    text: text.replace(/\n/g, '  \n'),
    direction: hotelTextDirection(text),
  };
}

/**
 * The language to report with a guest message, or undefined when the hotel wrote no
 * opening message in it. The encoder then saves the hotel's text in the conversation.
 */
export function getOpeningLanguage(config: WidgetConfig, lang: Language): Language | undefined {
  return config.openingMessage?.[lang] ? lang : undefined;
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

/** The name typed in a form of the chat, or '' when the form has none. */
export function nameFromForm(formData: Record<string, string | boolean>): string {
  return [formData.name, formData.firstName, formData.lastName]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .map((part) => part.trim())
    .join(' ');
}
