'use client';

import type { PinnedChatCardProps } from './types';
import { PinnedAmount, PinnedMedia, pinnedTypingState, StatusBody } from './shared';

export const themeMeta = { value: 'plain', label: 'Plain' } as const;

export default function PlainTheme({
  item,
  fontSize,
  accent,
  showTimestamp,
  timeStr,
  typedCount,
  status,
  typing = false,
  messageOnly = false,
  fluid = false,
  noShadow = false,
}: PinnedChatCardProps) {
  const { visible, showCursor } = pinnedTypingState(item, typing, typedCount, status);

  return (
    <div className={`pinned-font ${fluid ? 'w-full max-w-full' : 'max-w-[560px]'}${noShadow ? ' pin-no-shadow' : ''}`} style={{ animation: 'fadeIn 0.4s ease both' }}>
      {!messageOnly && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-black leading-none" style={{ fontSize, color: accent }}>{item.nickname}</span>
          <PinnedAmount value={item.amount} accent={accent} />
        </div>
      )}
      <div className={`text-white font-bold break-words leading-relaxed ${messageOnly ? '' : 'mt-1'}`} style={{ fontSize: fontSize + 1 }}>
        {status ? <StatusBody status={status} text={item.comment} /> : <>{visible}{showCursor && <span className="pin-type-cursor" />}</>}
      </div>
      {!status && <PinnedMedia media={item.media} accent={accent} maxHeight={180} />}
      {!messageOnly && showTimestamp && <div className="text-white/40 text-[10px] font-mono mt-1">{timeStr}</div>}
    </div>
  );
}
