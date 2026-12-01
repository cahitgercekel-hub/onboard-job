import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/db";
import { useAiAccess } from "@/lib/aiAccess";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { userMessage } from "@/lib/userError";

export function RecalculateFitnessSection() {
  const { user } = useAuth();
  const { requestAi } = useAiAccess();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  async function handleRecalculate() {
    if (!user) return;
    if (!(await requestAi("fitness_bulk"))) return;
    setRunning(true);
    setProgress(null);
    try {
      const { data: jobs, error } = await supabase
        .from("jobs")
        .select("id, job_description")
        .eq("user_id", user.id)
        .neq("status", "archived");

      if (error) throw error;

      const eligible = (jobs ?? []).filter((j) => (j.job_description ?? "").trim().length > 0);

      if (eligible.length === 0) {
        toast.info("No active jobs with a description to score.");
        return;
      }

      setProgress({ done: 0, total: eligible.length });
      let ok = 0;
      let fail = 0;

      for (let i = 0; i < eligible.length; i++) {
        const job = eligible[i];
        try {
          const { error: fnErr } = await supabase.functions.invoke("calculate-fitness", {
            body: { jobId: job.id },
          });
          if (fnErr) throw fnErr;
          ok++;
        } catch (e: any) {
          console.error("recalc failed for", job.id, e);
          fail++;
        }
        setProgress({ done: i + 1, total: eligible.length });
      }

      if (fail === 0) toast.success(`Recalculated fitness for ${ok} job${ok === 1 ? "" : "s"}.`);
      else toast.warning(`Done. ${ok} succeeded, ${fail} failed.`);
    } catch (e: any) {
      toast.error(await userMessage(e, "Couldn't recalculate the scores. Please try again."));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <h3 className="text-sm font-semibold text-foreground mb-1">Fitness Scoring</h3>
      <p className="text-xs text-muted-foreground mb-3">
        Re-runs AI fitness scoring against your current baseline CV for every job in your active board with a description.
        {progress && running && ` Processing ${progress.done}/${progress.total}…`}
      </p>
      <Button variant="outline" size="sm" onClick={handleRecalculate} disabled={running}>
        {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {running ? "Recalculating…" : "Recalculate fitness"}
      </Button>
    </div>
  );
}
