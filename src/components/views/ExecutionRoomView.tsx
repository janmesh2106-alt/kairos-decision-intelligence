/**
 * KAIROS v1.0 // Execution Room
 * 6-stage Kanban (Backlog, Planned, In Progress, Review, Blocked, Completed), Council Plan Generator, Blockers & Task Comments
 */

import React, { useEffect, useState } from 'react';
import {
  Plus,
  Sparkles,
  AlertTriangle,
  MessageSquare,
  X,
  CheckCircle2,
  GitBranch,
  History,
  FileCheck2,
} from 'lucide-react';
import type { Decision, ExecutionStage, ExecutionTask } from '../../types/kairos';

interface ExecutionRoomViewProps {
  decision: Decision | null;
  tasks: ExecutionTask[];
  onAddTask: (task: Partial<ExecutionTask>) => Promise<void>;
  onGenerateFromCouncil: (decisionId: string) => Promise<void>;
  onUpdateTask: (
    taskId: string,
    updates: Partial<ExecutionTask> & { statusNote?: string }
  ) => Promise<void>;
}

const STAGES: { id: ExecutionStage; label: string; color: string }[] = [
  { id: 'backlog', label: 'Backlog', color: '#777e80' },
  { id: 'planned', label: 'Planned', color: '#8f7954' },
  { id: 'in_progress', label: 'In Progress', color: '#c0a477' },
  { id: 'review', label: 'Review', color: '#d6be99' },
  { id: 'blocked', label: 'Blocked', color: '#c85a5a' },
  { id: 'completed', label: 'Completed', color: '#667f72' },
];

export const ExecutionRoomView: React.FC<ExecutionRoomViewProps> = ({
  decision,
  tasks,
  onAddTask,
  onGenerateFromCouncil,
  onUpdateTask,
}) => {
  const [selectedTask, setSelectedTask] = useState<ExecutionTask | null>(null);
  const [isCreatingTask, setIsCreatingTask] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [confirmDraftGenerate, setConfirmDraftGenerate] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>('');
  const [newOwner, setNewOwner] = useState<string>('Execution Lead');
  const [newDeadline, setNewDeadline] = useState<string>('2027-03-30');
  const [newBudget, setNewBudget] = useState<number>(50000);
  const [newBlocker, setNewBlocker] = useState<string>('');
  const [newComment, setNewComment] = useState<string>('');
  const [draftProgress, setDraftProgress] = useState<number>(0);
  const [draftStatusNote, setDraftStatusNote] = useState<string>('');
  const [draftEvidence, setDraftEvidence] = useState<string>('');
  const [isSavingDetail, setIsSavingDetail] = useState<boolean>(false);

  const scopedTasks = decision ? tasks.filter((t) => !t.decisionId || t.decisionId === decision.id) : tasks;
  const activeDetail = selectedTask ? tasks.find((t) => t.id === selectedTask.id) || selectedTask : null;

  useEffect(() => {
    if (activeDetail) {
      setDraftProgress(activeDetail.progressPercentage || 0);
      setDraftEvidence(activeDetail.completionEvidence || '');
      setDraftStatusNote('');
    }
  }, [activeDetail?.id, activeDetail?.progressPercentage, activeDetail?.completionEvidence]);

  const isRatifiedForExecution = decision
    ? ['approved', 'in_execution', 'monitored'].includes(decision.status)
    : false;

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await onAddTask({
      decisionId: decision?.id || '',
      title: newTitle.trim(),
      owner: newOwner.trim(),
      deadline: newDeadline,
      budgetAllocated: newBudget,
      priority: 'high',
      stage: 'backlog',
      progressPercentage: 0,
    });
    setNewTitle('');
    setIsCreatingTask(false);
  };

  const handleGenerate = async (forceConfirm = false) => {
    if (!decision) return;
    if (!isRatifiedForExecution && !forceConfirm) {
      setConfirmDraftGenerate(true);
      return;
    }
    setConfirmDraftGenerate(false);
    setIsGenerating(true);
    try {
      await onGenerateFromCouncil(decision.id);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleTaskDependency = async (task: ExecutionTask, depId: string) => {
    const current = new Set(task.dependencies || []);
    if (current.has(depId)) current.delete(depId);
    else current.add(depId);
    await onUpdateTask(task.id, {
      dependencies: [...current],
      statusNote: current.has(depId) ? 'Added upstream milestone dependency' : 'Removed milestone dependency',
    });
  };

  const taskMap = new Map(scopedTasks.map((t) => [t.id, t]));

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              EXECUTION ROOM // 6-STAGE WORKSTREAMS
            </span>
            <span className="mono text-xs text-[#777e80]">DECISION: {decision?.code || 'ALL'}</span>
            {decision && (
              <span
                className={`mono text-[10px] px-2 py-0.5 rounded uppercase ${
                  isRatifiedForExecution
                    ? 'bg-[#667f72]/20 text-[#667f72] border border-[#667f72]/30'
                    : 'bg-[#c0a477]/15 text-[#c0a477] border border-[#c0a477]/30'
                }`}
              >
                {isRatifiedForExecution ? 'RATIFIED EXECUTION' : `DRAFT WORKSTREAM (${decision.status})`}
              </span>
            )}
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            Milestone Kanban, Blocker Tracking & Council Task Synthesis
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            Convert Council directives into milestone-tracked workstreams across 6 operational stages with progress telemetry, dependency links, completion evidence, and immutable status history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {decision && (
            <button
              onClick={() => handleGenerate(false)}
              disabled={isGenerating}
              className="px-3.5 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477]/40 text-xs text-[#c0a477] font-semibold flex items-center space-x-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {isGenerating
                  ? 'Generating...'
                  : isRatifiedForExecution
                  ? 'Generate Plan from Council'
                  : 'Generate Draft Plan'}
              </span>
            </button>
          )}
          <button
            onClick={() => setIsCreatingTask(true)}
            className="px-4 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Inline Draft Confirmation Banner */}
      {confirmDraftGenerate && decision && (
        <div className="p-4 rounded bg-[#202326] border border-[#c0a477]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start space-x-2.5">
            <AlertTriangle className="w-4 h-4 text-[#c0a477] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#e7e2d9]">
                Decision {decision.code} is currently "{decision.status}" — not yet board ratified.
              </div>
              <div className="text-[#777e80]">
                Council-derived milestones generated now represent preparatory draft workstreams until human ratification is completed.
              </div>
            </div>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDraftGenerate(false)}
              className="px-3 py-1.5 rounded bg-[#111315] border border-[#e7e2d9]/15 text-[#777e80] hover:text-[#e7e2d9]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleGenerate(true)}
              className="px-3 py-1.5 rounded bg-[#c0a477] text-[#111315] font-semibold"
            >
              Generate Draft Plan
            </button>
          </div>
        </div>
      )}

      {/* Add Task Form */}
      {isCreatingTask && (
        <form onSubmit={handleCreateTask} className="p-5 rounded bg-[#202326] border border-[#c0a477]/40 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-[#c0a477]">NEW EXECUTION MILESTONE</span>
            <button type="button" onClick={() => setIsCreatingTask(false)} className="text-xs text-[#777e80]">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Milestone title..."
              className="sm:col-span-2 bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <input
              type="text"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              placeholder="Owner"
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-xs">
              <span className="mono text-[#777e80]">Budget ($):</span>
              <input
                type="number"
                value={newBudget}
                onChange={(e) => setNewBudget(Number(e.target.value))}
                className="w-32 bg-[#111315] border border-[#e7e2d9]/15 rounded px-2 py-1 text-xs mono text-[#c0a477]"
              />
            </div>
            <button type="submit" className="px-4 py-1.5 rounded bg-[#c0a477] text-[#111315] text-xs font-semibold">
              Save Milestone Task
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {scopedTasks.length === 0 && (
        <div className="p-8 rounded bg-[#202326] border border-[#e7e2d9]/10 text-center space-y-2">
          <CheckCircle2 className="w-7 h-7 text-[#c0a477] mx-auto opacity-80" />
          <div className="text-sm font-semibold text-[#e7e2d9]">No Execution Milestones Logged Yet</div>
          <p className="text-xs text-[#777e80] max-w-lg mx-auto">
            Add an execution milestone manually or synthesize an operational workstream from the 7-Agent Council recommendation.
          </p>
        </div>
      )}

      {/* 6-Stage Kanban Board */}
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {STAGES.map((stage) => {
          const stageTasks = scopedTasks.filter((t) => t.stage === stage.id);
          return (
            <div key={stage.id} className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col space-y-2.5 min-h-[420px]">
              <div className="flex items-center justify-between pb-2 border-b border-[#e7e2d9]/10">
                <span className="mono text-[11px] font-semibold text-[#e7e2d9] flex items-center space-x-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: stage.color }} />
                  <span>{stage.label}</span>
                </span>
                <span className="mono text-[10px] text-[#777e80] bg-[#111315] px-1.5 py-0.5 rounded">
                  {stageTasks.length}
                </span>
              </div>

              <div className="space-y-2.5 flex-1 overflow-y-auto">
                {stageTasks.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => setSelectedTask(task)}
                    className={`p-3 rounded bg-[#111315] border cursor-pointer transition-all hover:border-[#c0a477]/50 space-y-2 ${
                      activeDetail?.id === task.id ? 'border-[#c0a477]' : 'border-[#e7e2d9]/10'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] mono">
                      <span className="text-[#c0a477] font-semibold uppercase">{task.priority}</span>
                      {task.isOverdue ? (
                        <span className="text-[#c85a5a] font-bold">OVERDUE</span>
                      ) : (
                        <span className="text-[#667f72]">{task.progressPercentage}%</span>
                      )}
                    </div>

                    <div className="text-xs font-semibold text-[#e7e2d9] leading-snug">{task.title}</div>

                    {/* Progress bar */}
                    <div className="w-full h-1 bg-[#202326] rounded overflow-hidden">
                      <div
                        className="h-full bg-[#c0a477] transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, task.progressPercentage || 0))}%` }}
                      />
                    </div>

                    {task.dependencies.length > 0 && (
                      <div className="text-[10px] mono text-[#777e80] flex items-center space-x-1">
                        <GitBranch className="w-3 h-3 shrink-0 text-[#c0a477]" />
                        <span>{task.dependencies.length} dep(s)</span>
                      </div>
                    )}

                    {task.blockers.length > 0 && (
                      <div className="text-[10px] text-[#c85a5a] flex items-center space-x-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span className="truncate">{task.blockers[0]}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-[#777e80] pt-1 border-t border-[#e7e2d9]/5">
                      <span className="truncate max-w-[90px]">{task.owner}</span>
                      <span className="mono text-[#c0a477]">${(task.budgetAllocated / 1000).toFixed(0)}k</span>
                    </div>

                    <select
                      value={task.stage}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateTask(task.id, {
                          stage: e.target.value as ExecutionStage,
                          statusNote: `Kanban move to ${e.target.value}`,
                        })
                      }
                      className="w-full bg-[#202326] border border-[#e7e2d9]/10 rounded px-1.5 py-1 text-[10px] mono text-[#e7e2d9]"
                    >
                      {STAGES.map((s) => (
                        <option key={s.id} value={s.id}>
                          Move: {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Task Detail Drawer */}
      {activeDetail && (
        <div className="p-5 rounded bg-[#202326] border border-[#c0a477]/35 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
            <div>
              <span className="mono text-[10px] text-[#c0a477] uppercase">
                TASK INSPECTOR • {activeDetail.linkedRecommendation} • DUE {activeDetail.deadline}
              </span>
              <h3 className="text-sm font-bold text-[#e7e2d9]">{activeDetail.title}</h3>
            </div>
            <button onClick={() => setSelectedTask(null)} className="text-[#777e80] hover:text-[#e7e2d9]">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
            {/* Column 1: Progress, Evidence & Dependencies */}
            <div className="space-y-4">
              <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-2.5">
                <div className="flex items-center justify-between mono text-[10px] uppercase text-[#c0a477]">
                  <span>MILESTONE PROGRESS</span>
                  <span>{draftProgress}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={draftProgress}
                  onChange={(e) => setDraftProgress(Number(e.target.value))}
                  className="w-full accent-[#c0a477]"
                />
                <input
                  type="text"
                  value={draftStatusNote}
                  onChange={(e) => setDraftStatusNote(e.target.value)}
                  placeholder="Optional status transition note..."
                  className="w-full bg-[#202326] border border-[#e7e2d9]/10 rounded px-2.5 py-1 text-xs text-[#e7e2d9]"
                />
                <button
                  type="button"
                  disabled={isSavingDetail}
                  onClick={async () => {
                    setIsSavingDetail(true);
                    try {
                      await onUpdateTask(activeDetail.id, {
                        progressPercentage: draftProgress,
                        statusNote: draftStatusNote.trim() || `Progress updated to ${draftProgress}%`,
                      });
                      setDraftStatusNote('');
                    } finally {
                      setIsSavingDetail(false);
                    }
                  }}
                  className="w-full py-1.5 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs disabled:opacity-50"
                >
                  Save Progress
                </button>
              </div>

              <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-2">
                <div className="mono text-[10px] uppercase text-[#667f72] flex items-center space-x-1">
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Completion Evidence / Sign-off Artifact</span>
                </div>
                <textarea
                  rows={2}
                  value={draftEvidence}
                  onChange={(e) => setDraftEvidence(e.target.value)}
                  placeholder="Link deliverable URL, signed memo, or operational acceptance proof..."
                  className="w-full bg-[#202326] border border-[#e7e2d9]/10 rounded px-2.5 py-1.5 text-xs text-[#e7e2d9] resize-none"
                />
                <button
                  type="button"
                  disabled={isSavingDetail}
                  onClick={async () => {
                    setIsSavingDetail(true);
                    try {
                      await onUpdateTask(activeDetail.id, {
                        completionEvidence: draftEvidence.trim(),
                        statusNote: 'Updated completion evidence record',
                      });
                    } finally {
                      setIsSavingDetail(false);
                    }
                  }}
                  className="px-3 py-1 rounded bg-[#667f72] text-[#111315] font-semibold text-[11px]"
                >
                  Save Evidence
                </button>
              </div>
            </div>

            {/* Column 2: Blockers & Upstream Task Dependencies */}
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="mono text-[10px] uppercase text-[#c85a5a]">
                  Active Blockers ({activeDetail.blockers.length})
                </div>
                {activeDetail.blockers.map((b, i) => (
                  <div key={i} className="p-2 rounded bg-[#111315] text-[#c85a5a] text-[11px] flex items-center justify-between gap-2">
                    <span>• {b}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTask(activeDetail.id, {
                          blockers: activeDetail.blockers.filter((_, idx) => idx !== i),
                          statusNote: `Cleared blocker: ${b}`,
                        })
                      }
                      className="text-[10px] mono text-[#777e80] hover:text-[#e7e2d9]"
                    >
                      Clear
                    </button>
                  </div>
                ))}
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={newBlocker}
                    onChange={(e) => setNewBlocker(e.target.value)}
                    placeholder="Add blocker..."
                    className="flex-1 bg-[#111315] border border-[#e7e2d9]/15 rounded px-2.5 py-1 text-xs text-[#e7e2d9]"
                  />
                  <button
                    onClick={async () => {
                      if (!newBlocker.trim()) return;
                      await onUpdateTask(activeDetail.id, {
                        blockers: [...activeDetail.blockers, newBlocker.trim()],
                        statusNote: `Flagged blocker: ${newBlocker.trim()}`,
                      });
                      setNewBlocker('');
                    }}
                    className="px-3 py-1 rounded bg-[#c85a5a] text-[#111315] font-semibold text-xs"
                  >
                    Flag Blocker
                  </button>
                </div>
              </div>

              <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-2">
                <div className="mono text-[10px] uppercase text-[#c0a477] flex items-center space-x-1">
                  <GitBranch className="w-3 h-3" />
                  <span>Prerequisite Milestones ({activeDetail.dependencies.length})</span>
                </div>
                {scopedTasks.filter((t) => t.id !== activeDetail.id).length === 0 ? (
                  <div className="text-[11px] text-[#777e80]">No other milestones in this decision scope.</div>
                ) : (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {scopedTasks
                      .filter((t) => t.id !== activeDetail.id)
                      .map((cand) => {
                        const checked = (activeDetail.dependencies || []).includes(cand.id);
                        return (
                          <label key={cand.id} className="flex items-center space-x-2 text-[11px] text-[#e7e2d9] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleTaskDependency(activeDetail, cand.id)}
                              className="accent-[#c0a477]"
                            />
                            <span className="truncate">
                              {cand.title} ({cand.stage})
                            </span>
                          </label>
                        );
                      })}
                  </div>
                )}
                {activeDetail.dependencies.length > 0 && (
                  <div className="text-[10px] mono text-[#777e80]">
                    Linked: {activeDetail.dependencies.map((id) => taskMap.get(id)?.title || id).join(' • ')}
                  </div>
                )}
              </div>
            </div>

            {/* Column 3: Execution Notes & Immutable Status History */}
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="mono text-[10px] uppercase text-[#c0a477] flex items-center space-x-1">
                  <MessageSquare className="w-3 h-3" />
                  <span>Execution Notes ({(activeDetail.comments || []).length})</span>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {(activeDetail.comments || []).map((c) => (
                    <div key={c.id} className="p-2 rounded bg-[#111315] text-[11px] text-[#e7e2d9]">
                      <span className="mono text-[#c0a477]">{c.authorEmail}: </span>
                      {c.text}
                    </div>
                  ))}
                </div>
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Log execution update..."
                    className="flex-1 bg-[#111315] border border-[#e7e2d9]/15 rounded px-2.5 py-1 text-xs text-[#e7e2d9]"
                  />
                  <button
                    onClick={async () => {
                      if (!newComment.trim()) return;
                      const commentObj = {
                        id: `cmt-${Date.now()}`,
                        authorEmail: activeDetail.owner,
                        text: newComment.trim(),
                        createdAt: new Date().toISOString(),
                      };
                      await onUpdateTask(activeDetail.id, {
                        comments: [...(activeDetail.comments || []), commentObj],
                      });
                      setNewComment('');
                    }}
                    className="px-3 py-1 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs"
                  >
                    Add Note
                  </button>
                </div>
              </div>

              <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-2">
                <div className="mono text-[10px] uppercase text-[#777e80] flex items-center space-x-1">
                  <History className="w-3 h-3 text-[#c0a477]" />
                  <span>Status Audit History ({(activeDetail.statusHistory || []).length})</span>
                </div>
                {(activeDetail.statusHistory || []).length === 0 ? (
                  <div className="text-[11px] text-[#777e80]">No recorded stage or progress transitions yet.</div>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                    {[...(activeDetail.statusHistory || [])].reverse().map((h) => (
                      <div key={h.id} className="p-2 rounded bg-[#202326] text-[10px] space-y-0.5">
                        <div className="mono text-[#c0a477] flex items-center justify-between">
                          <span>
                            {h.previousStage} → {h.newStage} ({h.previousProgress}% → {h.newProgress}%)
                          </span>
                          <span className="text-[#777e80]">{h.changedAt.slice(0, 10)}</span>
                        </div>
                        {h.note && <div className="text-[#e7e2d9]">{h.note}</div>}
                        {h.changedByEmail && <div className="text-[#777e80] mono">by {h.changedByEmail}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

