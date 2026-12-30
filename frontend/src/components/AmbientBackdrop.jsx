export default function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden dark:hidden"
    >
      <div className="absolute -top-28 -left-24 h-[30rem] w-[30rem] rounded-full bg-amber-100/70 blur-3xl" />
      <div className="absolute top-1/4 -right-24 h-[28rem] w-[28rem] rounded-full bg-orange-100/50 blur-3xl" />
      <div className="absolute -bottom-32 left-1/3 h-[30rem] w-[30rem] rounded-full bg-stone-300/50 blur-3xl" />
    </div>
  );
}
