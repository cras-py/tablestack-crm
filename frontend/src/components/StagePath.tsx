import { Check } from "lucide-react";
import { OPEN_STAGES } from "../api/client";

interface StagePathProps {
  currentStage: string;
  saving?: boolean;
  onSelectStage: (stage: string) => void;
}

export function StagePath({ currentStage, saving, onSelectStage }: StagePathProps) {
  const isWon = currentStage === "6-Closed Won";
  const isLost = currentStage === "6-Closed Lost";
  const stages = [...OPEN_STAGES, isLost ? "6-Closed Lost" : "6-Closed Won"];
  const curIdx = stages.indexOf(currentStage);

  return (
    <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
      <div className="flex items-center justify-between mb-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F6B7A]">
          Sales Stage Path — Click any stage to update live
        </div>
        <div className="flex items-center gap-2">
          {!isWon && (
            <button
              disabled={saving}
              onClick={() => onSelectStage("6-Closed Won")}
              className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#E8F5F0] text-[#1F8A65] hover:bg-[#d4ede4] cursor-pointer"
            >
              Mark Closed Won
            </button>
          )}
          {!isLost && (
            <button
              disabled={saving}
              onClick={() => onSelectStage("6-Closed Lost")}
              className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#FDECEC] text-[#C93B3B] hover:bg-[#fadada] cursor-pointer"
            >
              Mark Closed Lost
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-6 gap-1.5">
        {stages.map((st, idx) => {
          const isCurrent = st === currentStage;
          const isCompleted = !isLost && curIdx > idx;
          let cls = "bg-[#FAF8F5] text-[#5F6B7A] border-[#E6E0D6] hover:border-[#E85D2A]";
          if (isCurrent && isWon) cls = "bg-[#1F8A65] text-white border-[#1F8A65]";
          else if (isCurrent && isLost) cls = "bg-[#C93B3B] text-white border-[#C93B3B]";
          else if (isCurrent) cls = "bg-[#E85D2A] text-white border-[#E85D2A]";
          else if (isCompleted) cls = "bg-[#E8F5F0] text-[#1F8A65] border-[#BFE4D6]";

          return (
            <button
              key={st}
              disabled={saving}
              onClick={() => onSelectStage(st)}
              className={`px-2 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${cls}`}
            >
              {isCompleted && <Check className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{st.replace(/^\d-/, "")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
