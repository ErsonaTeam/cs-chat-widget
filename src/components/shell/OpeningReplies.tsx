'use client';

import type { OpeningReply } from '@/config/opening';

interface OpeningRepliesProps {
  replies: OpeningReply[];
  onSelect: (text: string) => void;
}

/** Buttons under the opening message; gone once the guest writes. */
export default function OpeningReplies({ replies, onSelect }: OpeningRepliesProps) {
  if (replies.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 ps-9">
      {replies.map((reply) => (
        <button
          key={reply.label}
          type="button"
          dir="auto"
          onClick={() => onSelect(reply.text)}
          className="max-w-full [overflow-wrap:anywhere] px-3.5 py-2 rounded-full border border-primary/40 bg-surface text-sm font-medium text-primary text-start hover:bg-accent-light transition-colors"
        >
          {reply.label}
        </button>
      ))}
    </div>
  );
}
