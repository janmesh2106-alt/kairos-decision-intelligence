/**
 * KAIROS v1.0 // First-Time Executive Onboarding Walkthrough
 * Persists completion preference in localStorage and can be reopened from header or settings
 */

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  BookOpen,
  Users,
  Cpu,
  GitFork,
  Compass,
  ArrowRight,
  X,
  CheckCircle2,
} from 'lucide-react';

interface OnboardingModalProps {
  isOpen: boolean;
  isDemoMode: boolean;
  onClose: () => void;
  onSignIn?: () => void;
}

const STEPS = [
  {
    badge: 'STEP 01 // DECISION ARCHITECTURE',
    title: 'Formulate Decisions with Boundary Constraints',
    icon: ShieldCheck,
    body: 'Every strategic initiative begins in the Decision Lab with explicit capital commitments, time horizons, hard boundary constraints, and immutable version snapshots.',
    highlight: 'Lifecycle governance transitions decisions safely from Draft -> Investigating -> Simulating -> Recommended -> Approved -> In Execution -> Monitored.',
  },
  {
    badge: 'STEP 02 // EPISTEMIC LEDGER',
    title: 'Separate Facts from Unproven Assumptions',
    icon: BookOpen,
    body: 'Upload PDF, DOCX, CSV, or Markdown briefs into the Research Library. Gemini 4 extracts claims and tags each as FACT, ASSUMPTION, HYPOTHESIS, or RECOMMENDATION with multi-factor confidence and contradiction scanning.',
    highlight: 'Contradictory metrics and stale evidence trigger automatic What-Changed Alerts across your Decision Scorecard.',
  },
  {
    badge: 'STEP 03 // 7-AGENT COUNCIL & MONTE CARLO',
    title: 'Adversarial Multi-Agent Debate + Quantitative Proof',
    icon: Users,
    body: 'Convene 7 distinct specialist agents (Strategist, Researcher, Financial Analyst, Skeptic, Simulator, Risk Officer, Arbiter) and verify recommendations inside the Cholesky-correlated Monte Carlo Simulation Chamber.',
    highlight: 'Bridge Dependency Engine sensitivity shocks directly into quantitative NPV/IRR simulations and Board PDF Reports.',
  },
  {
    badge: 'STEP 04 // REALITY CALIBRATION LOOP',
    title: 'Close the Loop with Post-Decision Reality Tracking',
    icon: Compass,
    body: 'Track execution milestones across 6 operational stages and log real-world outcomes in the Reality Monitor to measure forecast bias and calibrate future leadership models.',
    highlight: 'Demo Sandbox is open for immediate exploration. Sign in with Google anytime to unlock persistent PostgreSQL workspaces, document ingestion, and RBAC governance.',
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  isDemoMode,
  onClose,
  onSignIn,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  const finish = () => {
    try {
      localStorage.setItem('kairos_onboarding_done', '1');
    } catch {}
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const step = STEPS[stepIdx];
  const Icon = step.icon;
  const isLast = stepIdx === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-[#111315] border border-[#c0a477]/40 rounded-lg w-full max-w-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#202326] border-b border-[#e7e2d9]/10 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              {step.badge}
            </span>
          </div>
          <button
            onClick={finish}
            className="text-[#777e80] hover:text-[#e7e2d9] p-1"
            aria-label="Close onboarding walkthrough"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start space-x-4">
            <div className="w-11 h-11 rounded bg-[#202326] border border-[#c0a477]/30 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5 text-[#c0a477]" />
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[#e7e2d9]">{step.title}</h2>
              <p className="text-xs text-[#e7e2d9]/85 leading-relaxed">{step.body}</p>
            </div>
          </div>

          <div className="p-4 rounded bg-[#202326] border-l-2 border-[#c0a477] text-xs text-[#777e80] leading-relaxed">
            {step.highlight}
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center space-x-1.5">
              {STEPS.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setStepIdx(i)}
                  className={`h-1.5 rounded-full transition-all ${
                    i === stepIdx ? 'w-8 bg-[#c0a477]' : 'w-2 bg-[#292d30]'
                  }`}
                  aria-label={`Go to step ${i + 1}`}
                />
              ))}
            </div>

            <div className="flex items-center space-x-2">
              {isDemoMode && onSignIn && (
                <button
                  onClick={() => {
                    finish();
                    onSignIn();
                  }}
                  className="px-3.5 py-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#c0a477]/40 text-xs text-[#c0a477] font-medium"
                >
                  Sign In with Google
                </button>
              )}
              {stepIdx > 0 && (
                <button
                  onClick={() => setStepIdx((s) => s - 1)}
                  className="px-3.5 py-2 rounded bg-[#202326] hover:bg-[#292d30] text-xs text-[#777e80] hover:text-[#e7e2d9]"
                >
                  Previous
                </button>
              )}
              {!isLast ? (
                <button
                  onClick={() => setStepIdx((s) => s + 1)}
                  className="px-4 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  onClick={finish}
                  className="px-4 py-2 rounded bg-[#667f72] hover:bg-[#7a9687] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Enter KAIROS OS</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
