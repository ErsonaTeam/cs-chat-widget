import type { Language } from '@/utils/i18n';

export type QuickActionId = 'availability' | 'prices' | 'packages';

export const ALL_QUICK_ACTIONS: QuickActionId[] = ['availability', 'prices', 'packages'];

/** A text the hotel wrote per language; a language it left empty is missing. */
export type LocalizedText = Partial<Record<Language, string>>;

export interface WidgetConfig {
  widgetId: string;
  hotelName: string | null;
  selectedTheme: string;
  enabledLanguages: Language[];
  defaultLanguage: Language;
  showLanguageSelector: boolean;
  logoUrl: string | null;
  backgroundImageUrl: string | null;
  quickActionsEnabled: boolean;
  enabledQuickActions: QuickActionId[];
  // Guest details asked before the chat (SCRUM-1089). None shown = the chat opens straight away.
  showName: boolean;
  nameRequired: boolean;
  showEmail: boolean;
  emailRequired: boolean;
  showPhone: boolean;
  phoneRequired: boolean;
  headerTitle: LocalizedText | null;
  openingMessage: LocalizedText | null;
  quickReplies: LocalizedText[];
  launcherImageUrl: string | null;
  /** The bubble next to the floating button; null = no bubble */
  teaser: { text: LocalizedText; delaySeconds: number } | null;
}

export const DEFAULT_WIDGET_CONFIG: Omit<WidgetConfig, 'widgetId'> = {
  hotelName: null,
  selectedTheme: 'urban',
  enabledLanguages: ['HE', 'EN'],
  defaultLanguage: 'HE',
  showLanguageSelector: true,
  logoUrl: null,
  backgroundImageUrl: null,
  quickActionsEnabled: true,
  enabledQuickActions: ['availability', 'prices', 'packages'],
  // A required name only
  showName: true,
  nameRequired: true,
  showEmail: false,
  emailRequired: false,
  showPhone: false,
  phoneRequired: false,
  headerTitle: null,
  openingMessage: null,
  quickReplies: [],
  launcherImageUrl: null,
  teaser: null,
};
