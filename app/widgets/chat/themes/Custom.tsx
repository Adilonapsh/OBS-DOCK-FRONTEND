'use client';

import { useMemo } from 'react';
import type { ChatThemeProps } from './types';
import { CustomThemeFrame } from '../custom/CustomThemeFrame';
import { createDefaultCustomTheme } from '../custom/defaultTemplate';
import type { CustomChatRuntimeData } from '../custom/types';
import { formatChatTime } from './chatFilters';

export const themeMeta = { value: 'custom', label: 'Custom - HTML/CSS/JS' } as const;

const DEFAULT_CUSTOM_THEME = createDefaultCustomTheme('default', 'Default');

export default function CustomTheme(props: ChatThemeProps) {
  const {
    chats,
    font,
    fontSize,
    accent,
    bg,
    bgOpacity,
    textColor,
    horizontal = false,
    inline = false,
    showAvatar,
    showPlatform,
    showTimestamp,
    showBadges,
    showUsername = true,
    showMessage = true,
    timeFormat = '24-hour',
    lineSpacing = 1.4,
    anim,
    hideAnim,
    hideAfter,
    bttv,
    maxMessages,
    bttvMap,
    exitingIds,
    useChatBubbles = false,
    bubbleColor = '#1d1d1d',
    bubbleOpacity = 0.9,
    groupConsecutiveMessages = false,
    highlightMentions = false,
    align = 'left',
    customTheme,
  } = props;

  const data = useMemo<CustomChatRuntimeData>(() => ({
    settings: {
      font,
      fontSize,
      accent,
      bg,
      bgOpacity,
      textColor: textColor || '',
      align,
      horizontal,
      inline,
      showAvatar,
      showPlatform,
      showTimestamp,
      showBadges,
      showUsername,
      showMessage,
      timeFormat,
      lineSpacing,
      anim,
      hideAnim: hideAnim || 'fadeOut',
      hideAfter,
      bttv,
      maxMessages,
      useChatBubbles,
      bubbleColor,
      bubbleOpacity,
      groupConsecutiveMessages,
      highlightMentions,
    },
    chats: chats.map((c) => ({
      id: c.id,
      nickname: c.nickname,
      comment: c.comment,
      avatar: c.profilePictureUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(c.nickname || 'U')}&background=222&color=fff`,
      platform: c.platform || 'tiktok',
      timestamp: c.timestamp || 0,
      timeText: formatChatTime(c.timestamp, timeFormat),
      badges: Array.isArray(c.badges) ? c.badges.map((b) => String(b)) : [],
      color: c.color || '',
      emotes: Array.isArray(c.emotes)
        ? c.emotes.map((e) => ({ name: String(e.name || ''), imageUrl: String(e.imageUrl || '') }))
        : [],
      exiting: !!exitingIds?.has(c.id),
    })),
    bttvMap: bttv ? bttvMap : {},
  }), [
    chats, font, fontSize, accent, bg, bgOpacity, textColor, align, horizontal, inline,
    showAvatar, showPlatform, showTimestamp, showBadges, showUsername, showMessage,
    timeFormat, lineSpacing, anim, hideAnim, hideAfter, bttv, maxMessages,
    useChatBubbles, bubbleColor, bubbleOpacity, groupConsecutiveMessages,
    highlightMentions, bttvMap, exitingIds,
  ]);

  return (
    <div className="chat-custom-theme w-full" style={{ width: '100%', maxWidth: horizontal ? 'none' : 420 }}>
      <CustomThemeFrame theme={customTheme ?? DEFAULT_CUSTOM_THEME} data={data} />
    </div>
  );
}
