interface HygieneFlags {
  flag_past_due?: boolean;
  flag_past_due_close_date?: boolean;
  flag_excessive_push?: boolean;
  flag_excessive_pushes?: boolean;
  flag_bad_next_step?: boolean;
  flag_missing_or_stale_next_step?: boolean;
  flag_no_primary_quote?: boolean;
  flag_sync_drift?: boolean;
  flag_quote_oli_sync_drift?: boolean;
  flag_stage2_no_quote?: boolean;
  push_count?: number;
}

export function HygieneBadges({ flags }: { flags: HygieneFlags }) {
  const pills: { label: string; tone: "red" | "amber" }[] = [];
  if (flags.flag_past_due || flags.flag_past_due_close_date) {
    pills.push({ label: "Past Due", tone: "red" });
  }
  if (flags.flag_excessive_push || flags.flag_excessive_pushes) {
    pills.push({ label: `Push ${flags.push_count ?? "3+"}x`, tone: "red" });
  }
  if (flags.flag_bad_next_step || flags.flag_missing_or_stale_next_step) {
    pills.push({ label: "No Next Step", tone: "amber" });
  }
  if (flags.flag_no_primary_quote) {
    pills.push({ label: "No Primary Quote", tone: "amber" });
  }
  if (flags.flag_sync_drift || flags.flag_quote_oli_sync_drift) {
    pills.push({ label: "Quote Sync Drift", tone: "red" });
  }
  if (pills.length === 0) {
    return (
      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F5F0] text-[#1F8A65]">
        Clean
      </span>
    );
  }
  return (
    <div className="flex flex-wrap gap-1">
      {pills.map((p) => (
        <span
          key={p.label}
          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
            p.tone === "red"
              ? "bg-[#FDECEC] text-[#C93B3B]"
              : "bg-[#FEF5E7] text-[#D98A1C]"
          }`}
        >
          {p.label}
        </span>
      ))}
    </div>
  );
}
