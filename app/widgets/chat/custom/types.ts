// Tipe & batas untuk tema Chat Overlay custom (HTML/CSS/JS).
// Kode tema hanya dieksekusi di dalam iframe sandbox di halaman display.

export type CustomChatTheme = {
  id: string;
  name: string;
  html: string;
  css: string;
  js: string;
  updatedAt: number;
};

export type CustomChatEmote = {
  name: string;
  imageUrl: string;
};

export type CustomChatRuntimeChat = {
  id: string;
  nickname: string;
  comment: string;
  avatar: string;
  platform: string;
  timestamp: number;
  timeText: string;
  badges: string[];
  color: string;
  emotes: CustomChatEmote[];
  exiting: boolean;
};

export type CustomChatRuntimeSettings = {
  font: string;
  fontSize: number;
  accent: string;
  bg: string;
  bgOpacity: number;
  textColor: string;
  align: string;
  horizontal: boolean;
  inline: boolean;
  showAvatar: boolean;
  showPlatform: boolean;
  showTimestamp: boolean;
  showBadges: boolean;
  showUsername: boolean;
  showMessage: boolean;
  timeFormat: string;
  lineSpacing: number;
  anim: string;
  hideAnim: string;
  hideAfter: number;
  bttv: boolean;
  maxMessages: number;
  useChatBubbles: boolean;
  bubbleColor: string;
  bubbleOpacity: number;
  groupConsecutiveMessages: boolean;
  highlightMentions: boolean;
};

export type CustomChatRuntimeData = {
  settings: CustomChatRuntimeSettings;
  chats: CustomChatRuntimeChat[];
  bttvMap: Record<string, string>;
};

export const CUSTOM_THEME_LIMITS = {
  maxThemes: 30,
  maxName: 40,
  maxHtml: 15000,
  maxCss: 20000,
  maxJs: 20000,
  maxTotal: 32000,
  // Batas aman panjang parameter URL `ct` agar URL total + header tetap di
  // bawah batas header HTTP server (menghindari 431 / 414).
  maxUrlParam: 8000,
} as const;

export function customThemeTotalSize(theme: Pick<CustomChatTheme, 'html' | 'css' | 'js'>): number {
  return theme.html.length + theme.css.length + theme.js.length;
}
