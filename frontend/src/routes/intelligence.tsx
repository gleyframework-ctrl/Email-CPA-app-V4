import { createFileRoute } from "@tanstack/react-router";
import { AgentIntelligenceHubPanel } from "@/components/AgentIntelligenceHubPanel";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/intelligence")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Agent Intelligence Hub — Income Engine" },
      {
        name: "description",
        content:
          "Inspect live AI decision-making workflows, goal-oriented automation tasks, and continuous learning logs.",
      },
    ],
  }),
  component: AgentIntelligenceHubPage,
});

function AgentIntelligenceHubPage() {
  return (
    <AppShell title="Agent Intelligence Hub">
      <div className="mx-auto max-w-[1440px]">
        <AgentIntelligenceHubPanel />
      </div>
    </AppShell>
  );
}
