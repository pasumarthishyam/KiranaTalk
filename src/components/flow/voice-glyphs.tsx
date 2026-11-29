/**
 * A round chat bubble holding a voice wave: a voice note as it arrives on WhatsApp. Drawn in
 * `currentColor`; decorative.
 */
export function VoiceNoteBubble({ size = 22 }: { size?: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3a9 9 0 1 1-4.2 17L3.5 21l1.1-4.1A9 9 0 0 1 12 3Z" />
      <path d="M8.2 10.6v2.8M10.7 8.6v6.8M13.3 9.8v4.4M15.8 11v2" />
    </svg>
  );
}
