export const CardArrow = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 16 16" className={`flex-shrink-0 ${className ?? ''}`}>
    <path
      d="M4.5 11.5l7-7M6 4.5h5.5V10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
