/**
 * KAIROS v1.0 // System Administration, RBAC & Audit Integrity Settings
 * Uses Gemini 4 models exclusively, PostgreSQL settings persistence, Team RBAC controls, and SHA-256 Audit Chain Verification
 */

import React, { useState, useEffect } from 'react';
import {
  Shield,
  CheckCircle2,
  Sparkles,
  Users,
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  Activity,
} from 'lucide-react';
import type {
  AuditChainVerification,
  EvidenceItem,
  ModelConfigHistoryRecord,
  SystemSettingsRecord,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceState,
} from '../../types/kairos';
import { DEFAULT_CATEGORY_FRESHNESS_DAYS } from '../../utils/epistemic';
import { KairosAPI } from '../../services/api';

interface SettingsViewProps {
  workspace: WorkspaceState;
  initialSettings: SystemSettingsRecord | null;
  onSettingsUpdated: (settings: SystemSettingsRecord) => void;
  onSwitchWorkspace: (id: number) => void;
  onSignIn: () => void;
  onOpenOnboarding: () => void;
}

const GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    badge: 'DEFAULT FREE-TIER',
    description: 'High-speed balanced Gemini 4 model for structured multi-agent reasoning and claim extraction.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    badge: 'ULTRA-FAST',
    description: 'Lowest-latency Gemini model optimized for rapid screening and lightweight triage.',
  },
  {
    id: 'gemini-4-neon',
    badge: 'DEEP REASONING (PAID)',
    description: 'Advanced reasoning model for adversarial red-teaming and cross-document contradiction analysis.',
  },
  {
    id: 'gemini-4-carbon',
    badge: 'FRONTIER (PAID)',
    description: 'Frontier complexity Gemini 4 engine for board-critical strategic syntheses.',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  workspace,
  initialSettings,
  onSettingsUpdated,
  onSwitchWorkspace,
  onSignIn,
  onOpenOnboarding,
}) => {
  const [activeModel, setActiveModel] = useState<string>(initialSettings?.activeModel || 'gemini-4-hydrogen');
  const [allowFallback, setAllowFallback] = useState<boolean>(initialSettings?.allowFallback ?? true);
  const [requireDualApproval, setRequireDualApproval] = useState<boolean>(
    initialSettings?.requireDualApproval ?? false
  );
  const [preventSelfApproval, setPreventSelfApproval] = useState<boolean>(
    initialSettings?.preventSelfApproval ?? true
  );
  const [freshnessThresholdDays, setFreshnessThresholdDays] = useState<number>(
    initialSettings?.freshnessThresholdDays ?? 180
  );
  const [categoryFreshnessPolicies, setCategoryFreshnessPolicies] = useState<
    Record<EvidenceItem['sourceType'], number>
  >({
    ...DEFAULT_CATEGORY_FRESHNESS_DAYS,
    ...(initialSettings?.categoryFreshnessPolicies || {}),
  });

  const [members, setMembers] = useState<WorkspaceMemberRecord[]>([]);
  const [modelHistory, setModelHistory] = useState<ModelConfigHistoryRecord[]>([]);
  const [auditVerification, setAuditVerification] = useState<AuditChainVerification | null>(null);
  const [healthStatus, setHealthStatus] = useState<{
    status: string;
    timestamp: string;
    dbHealthy: boolean;
    aiEngineActive: boolean;
  } | null>(null);
  const [inviteEmail, setInviteEmail] = useState<string>('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('analyst');
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (initialSettings) {
      setActiveModel(initialSettings.activeModel);
      setAllowFallback(initialSettings.allowFallback);
      setRequireDualApproval(initialSettings.requireDualApproval);
      setPreventSelfApproval(initialSettings.preventSelfApproval);
      setFreshnessThresholdDays(initialSettings.freshnessThresholdDays);
      setCategoryFreshnessPolicies({
        ...DEFAULT_CATEGORY_FRESHNESS_DAYS,
        ...(initialSettings.categoryFreshnessPolicies || {}),
      });
    }
  }, [initialSettings]);

  useEffect(() => {
    KairosAPI.getHealth()
      .then((h) => setHealthStatus(h))
      .catch(() => setHealthStatus(null));

    if (!workspace.isAuthenticated) return;
    Promise.all([KairosAPI.getWorkspaceMembers(), KairosAPI.getModelConfigHistory()])
      .then(([m, h]) => {
        setMembers(m);
        setModelHistory(h);
      })
      .catch(() => {});
  }, [workspace.isAuthenticated, workspace.currentWorkspaceId]);

  const handleSaveSettings = async () => {
    setErrorMsg('');
    if (!workspace.isAuthenticated) {
      setErrorMsg('Sign in with Google to save configuration to PostgreSQL.');
      return;
    }
    try {
      const updated = await KairosAPI.updateSettings({
        activeModel,
        allowFallback,
        requireDualApproval,
        preventSelfApproval,
        freshnessThresholdDays,
        categoryFreshnessPolicies,
      });
      onSettingsUpdated(updated);
      setModelHistory(await KairosAPI.getModelConfigHistory());
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!inviteEmail.trim()) return;
    try {
      const created = await KairosAPI.inviteMember(inviteEmail.trim(), inviteRole);
      setMembers((prev) => [...prev.filter((m) => m.email !== created.email), created]);
      setInviteEmail('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to invite member.');
    }
  };

  const handleVerifyAudit = async () => {
    setErrorMsg('');
    try {
      const res = await KairosAPI.verifyAuditChain();
      setAuditVerification(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Audit verification failed.');
    }
  };

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-5xl mx-auto">
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              SYSTEM & MODEL ADMINISTRATION
            </span>
            <span className="mono text-xs text-[#667f72]">
              {workspace.isDemoMode ? 'DEMO SANDBOX' : 'POSTGRESQL + RBAC'}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            AI Routing, Governance Policies & Audit Verification
          </h1>
          <p className="text-xs text-[#777e80] max-w-2xl leading-relaxed">
            Configure Gemini 4 inference routing, board approval quorum policies, evidence freshness thresholds, and team RBAC permissions.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={onOpenOnboarding}
            className="px-3 py-1.5 rounded bg-[#111315] border border-[#e7e2d9]/15 text-xs text-[#c0a477] flex items-center space-x-1.5"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Reopen Walkthrough</span>
          </button>
          {savedSuccess && (
            <div className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-[#667f72]/20 border border-[#667f72] text-[#667f72] mono text-xs">
              <CheckCircle2 className="w-4 h-4" />
              <span>Saved</span>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded bg-[#c85a5a]/15 border border-[#c85a5a]/40 text-xs text-[#e7e2d9] flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-[#c85a5a]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Gemini 4 Model Routing */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
        <div className="flex items-center space-x-2 pb-3 border-b border-[#e7e2d9]/10">
          <Sparkles className="w-4 h-4 text-[#c0a477]" />
          <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
            GEMINI MULTI-AGENT INFERENCE ROUTING
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {GEMINI_MODELS.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => setActiveModel(m.id)}
              className={`p-4 rounded border text-left transition-all ${
                activeModel === m.id
                  ? 'bg-[#111315] border-[#c0a477]'
                  : 'bg-[#111315]/50 border-[#e7e2d9]/10 hover:border-[#e7e2d9]/25'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="mono text-xs font-bold text-[#c0a477]">{m.id}</span>
                <span className="mono text-[10px] text-[#667f72] bg-[#667f72]/15 px-1.5 py-0.5 rounded">
                  {m.badge}
                </span>
              </div>
              <p className="text-xs text-[#777e80] mt-1">{m.description}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
          <label className="flex items-center space-x-2 p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 cursor-pointer">
            <input
              type="checkbox"
              checked={allowFallback}
              onChange={(e) => setAllowFallback(e.target.checked)}
              className="accent-[#c0a477]"
            />
            <span className="text-[#e7e2d9]">Allow Deterministic Fallback</span>
          </label>

          <label
            className={`flex items-center space-x-2 p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 ${
              workspace.currentUser.workspaceRole === 'owner' ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
            }`}
            title={
              workspace.currentUser.workspaceRole === 'owner'
                ? 'Require two distinct reviewers for board approval'
                : 'Owner role required to change board governance policies'
            }
          >
            <input
              type="checkbox"
              checked={requireDualApproval}
              disabled={workspace.currentUser.workspaceRole !== 'owner'}
              onChange={(e) => setRequireDualApproval(e.target.checked)}
              className="accent-[#c0a477]"
            />
            <span className="text-[#e7e2d9]">Require Dual Approval Quorum</span>
          </label>

          <label
            className={`flex items-center space-x-2 p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 ${
              workspace.currentUser.workspaceRole === 'owner' ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
            }`}
            title={
              workspace.currentUser.workspaceRole === 'owner'
                ? 'Block decision authors from approving their own decisions'
                : 'Owner role required to change board governance policies'
            }
          >
            <input
              type="checkbox"
              checked={preventSelfApproval}
              disabled={workspace.currentUser.workspaceRole !== 'owner'}
              onChange={(e) => setPreventSelfApproval(e.target.checked)}
              className="accent-[#c0a477]"
            />
            <span className="text-[#e7e2d9]">Prevent Self-Approval</span>
          </label>
        </div>

        <div className="space-y-3 pt-2 border-t border-[#e7e2d9]/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2 text-xs">
              <span className="mono text-[#777e80]">Default Evidence Freshness Threshold (Days):</span>
              <input
                type="number"
                min={7}
                max={1095}
                value={freshnessThresholdDays}
                onChange={(e) => setFreshnessThresholdDays(Number(e.target.value) || 180)}
                className="w-24 bg-[#111315] border border-[#e7e2d9]/15 rounded px-2 py-1 mono text-[#c0a477]"
              />
            </div>

            <button
              onClick={handleSaveSettings}
              className="px-5 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs tracking-wider"
            >
              SAVE POLICY & MODEL CONFIG
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
            {(Object.keys(DEFAULT_CATEGORY_FRESHNESS_DAYS) as EvidenceItem['sourceType'][]).map((sourceType) => (
              <label key={sourceType} className="p-2.5 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1 text-[10px]">
                <span className="mono uppercase text-[#777e80] block truncate">
                  {sourceType.replace(/_/g, ' ')}
                </span>
                <input
                  type="number"
                  min={7}
                  max={1095}
                  value={categoryFreshnessPolicies[sourceType] ?? DEFAULT_CATEGORY_FRESHNESS_DAYS[sourceType]}
                  onChange={(e) =>
                    setCategoryFreshnessPolicies((prev) => ({
                      ...prev,
                      [sourceType]: Math.max(7, Number(e.target.value) || DEFAULT_CATEGORY_FRESHNESS_DAYS[sourceType]),
                    }))
                  }
                  className="w-full bg-[#202326] border border-[#e7e2d9]/15 rounded px-2 py-1 mono text-[#c0a477]"
                />
              </label>
            ))}
          </div>
        </div>

        {modelHistory.length > 0 && (
          <div className="pt-3 border-t border-[#e7e2d9]/10 space-y-1.5">
            <div className="mono text-[10px] uppercase text-[#777e80]">Model Routing Change History</div>
            {modelHistory.slice(0, 5).map((h) => (
              <div key={h.id} className="text-[11px] mono text-[#777e80]">
                [{h.createdAt.slice(0, 19)}] {h.previousModel || 'default'} →{' '}
                <span className="text-[#c0a477]">{h.newModel}</span> by {h.changedByEmail}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Workspace & Team RBAC */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
          <div className="flex items-center space-x-2">
            <Users className="w-4 h-4 text-[#c0a477]" />
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
              WORKSPACE RBAC & TEAM ACCESS
            </h3>
          </div>
          {workspace.workspaceList && workspace.workspaceList.length > 1 && (
            <select
              value={workspace.currentWorkspaceId || ''}
              onChange={(e) => onSwitchWorkspace(Number(e.target.value))}
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-2.5 py-1 text-xs text-[#e7e2d9]"
            >
              {workspace.workspaceList.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.role})
                </option>
              ))}
            </select>
          )}
        </div>

        {!workspace.isAuthenticated ? (
          <div className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/10 flex items-center justify-between text-xs">
            <span className="text-[#777e80]">
              Sign in with Google to manage tenant workspaces, invite team members, and verify cryptographic audit chains.
            </span>
            <button onClick={onSignIn} className="px-3.5 py-1.5 rounded bg-[#c0a477] text-[#111315] font-semibold">
              Sign In with Google
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={handleInviteMember} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@organization.com"
                className="flex-1 bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
                className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
              >
                <option value="admin">Admin</option>
                <option value="executive">Executive</option>
                <option value="analyst">Analyst</option>
                <option value="researcher">Researcher</option>
                <option value="reviewer">Reviewer</option>
                <option value="observer">Observer</option>
              </select>
              <button type="submit" className="px-4 py-1.5 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs">
                Invite Member
              </button>
            </form>

            <div className="space-y-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#e7e2d9]">{m.displayName}</div>
                    <div className="text-[11px] mono text-[#777e80]">{m.email}</div>
                  </div>
                  <select
                    value={m.role}
                    disabled={m.role === 'owner' && workspace.currentUser.workspaceRole !== 'owner'}
                    onChange={async (e) => {
                      try {
                        const updated = await KairosAPI.updateMemberRole(m.id, e.target.value as WorkspaceRole);
                        setMembers((prev) => prev.map((x) => (x.id === m.id ? updated : x)));
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Role update rejected.');
                      }
                    }}
                    className="bg-[#202326] border border-[#e7e2d9]/15 rounded px-2.5 py-1 text-xs mono text-[#c0a477] disabled:opacity-60"
                  >
                    {workspace.currentUser.workspaceRole === 'owner' || m.role === 'owner' ? (
                      <option value="owner">owner</option>
                    ) : null}
                    <option value="admin">admin</option>
                    <option value="executive">executive</option>
                    <option value="analyst">analyst</option>
                    <option value="researcher">researcher</option>
                    <option value="reviewer">reviewer</option>
                    <option value="observer">observer</option>
                  </select>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Cryptographic Audit Chain Integrity Verifier */}
      {workspace.isAuthenticated && (
        <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
            <div className="flex items-center space-x-2">
              <Shield className="w-4 h-4 text-[#c0a477]" />
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                TAMPER-EVIDENT AUDIT CHAIN VERIFICATION
              </h3>
            </div>
            <button
              onClick={handleVerifyAudit}
              className="px-4 py-1.5 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477]/40 text-xs text-[#c0a477] font-semibold flex items-center space-x-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verify SHA-256 Chain</span>
            </button>
          </div>

          {auditVerification && (
            <div
              className={`p-4 rounded border text-xs flex items-center justify-between ${
                auditVerification.valid
                  ? 'bg-[#667f72]/15 border-[#667f72]/40 text-[#e7e2d9]'
                  : 'bg-[#c85a5a]/15 border-[#c85a5a]/40 text-[#e7e2d9]'
              }`}
            >
              <div>
                <div className="font-bold">
                  {auditVerification.valid
                    ? `Audit Chain Verified (${auditVerification.totalEvents} hash-linked events)`
                    : `Tampering detected at event ${auditVerification.brokenAtEventId}`}
                </div>
                <div className="mono text-[10px] text-[#777e80] mt-0.5">Checked: {auditVerification.checkedAt}</div>
              </div>
              <span className="mono text-xs font-bold uppercase text-[#667f72]">
                {auditVerification.valid ? 'INTACT' : 'BROKEN'}
              </span>
            </div>
          )}
        </div>
      )}
      {/* Live System Health & Operational Readiness */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
          <div className="flex items-center space-x-2">
            <Activity className="w-4 h-4 text-[#667f72]" />
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
              SYSTEM HEALTH & OPERATIONAL TELEMETRY
            </h3>
          </div>
          <button
            type="button"
            onClick={() => KairosAPI.getHealth().then(setHealthStatus).catch(() => setHealthStatus(null))}
            className="px-3 py-1 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[11px] mono text-[#c0a477]"
          >
            Refresh Check
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10">
            <div className="mono text-[10px] uppercase text-[#777e80]">Cloud SQL PostgreSQL</div>
            <div className={`mono font-bold mt-1 ${healthStatus?.dbHealthy ? 'text-[#667f72]' : 'text-[#c85a5a]'}`}>
              {healthStatus ? (healthStatus.dbHealthy ? 'CONNECTED // HEALTHY' : 'DEGRADED') : 'CHECKING...'}
            </div>
          </div>
          <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10">
            <div className="mono text-[10px] uppercase text-[#777e80]">Gemini Orchestrator</div>
            <div className={`mono font-bold mt-1 ${healthStatus?.aiEngineActive ? 'text-[#667f72]' : 'text-[#c0a477]'}`}>
              {healthStatus ? (healthStatus.aiEngineActive ? 'ACTIVE' : 'FALLBACK STANDBY') : 'CHECKING...'}
            </div>
          </div>
          <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10">
            <div className="mono text-[10px] uppercase text-[#777e80]">Document Retention & Cap</div>
            <div className="mono font-bold text-[#e7e2d9] mt-1">10 MB / WORKSPACE SCOPED</div>
          </div>
        </div>
      </div>
    </div>
  );
};
