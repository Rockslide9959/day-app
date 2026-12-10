export default function LockIcon({ open = false, className = "" }: { open?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none">
      <path
        d={open ? "M7.5 10V7a4.5 4.5 0 0 1 8.8-1.3" : "M7.5 10V7a4.5 4.5 0 0 1 9 0v3"}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M6 10h12a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 6 10Zm6 3a1.6 1.6 0 0 0-.8 3v1.6a.8.8 0 0 0 1.6 0V16a1.6 1.6 0 0 0-.8-3Z"
      />
    </svg>
  );
}
