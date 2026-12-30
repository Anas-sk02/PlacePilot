export default function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden dark:hidden"
    >
      <div className="absolute -top-32 -left-24 h-[28rem] w-[28rem] rounded-full bg-slate-300/55 blur-3xl" />
      <div className="absolute top-1/4 -right-24 h-[26rem] w-[26rem] rounded-full bg-sky-200/45 blur-3xl" />
      <div className="absolute -bottom-32 left-1/3 h-[28rem] w-[28rem] rounded-full bg-stone-300/50 blur-3xl" />
    </div>
  );
}
