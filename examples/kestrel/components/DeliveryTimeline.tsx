/** A component from the repository: drawn once at build time into plain HTML. */
export default function DeliveryTimeline({ attempts = 3 }: { attempts?: number }) {
  return (
    <div className="flex gap-2 items-center flex-wrap">
      {Array.from({ length: attempts }, (_, i) => (
        <span key={i} className="rounded-full border border-border-strong px-3 py-1 text-sm">
          Attempt {i + 1}
        </span>
      ))}
    </div>
  );
}
