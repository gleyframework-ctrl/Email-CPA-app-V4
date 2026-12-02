import { createFileRoute } from "@tanstack/react-router";
import { Footer } from "@/components/Footer";
import { HeroSection } from "@/components/HeroSection";
import { OneMinuteGuideSection } from "@/components/OneMinuteGuideSection";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="flex-1 flex flex-col bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      <main className="flex-1">
        <HeroSection />
        <OneMinuteGuideSection />
      </main>

      <Footer />
    </div>
  );
}
