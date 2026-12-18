/**
 * KAIROS v1.0 // Executive Command Bar & Header
 * Workspace tenant switcher, Google Auth session control, decision switcher, and live notifications
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  Bell,
  ChevronDown,
  Building2,
  Clock,
  AlertTriangle,
  CheckCircle2,
  LogIn,
  LogOut,
  HelpCircle,
  Info,
  Check,
  Database,
  Menu,
} from 'lucide-react';
import type { Decision, NotificationItem, WorkspaceState } from '../types/kairos';
import type { NavViewId } from './NavigationSidebar';

interface ExecutiveHeaderProps {
  workspace: WorkspaceState;
  decisions: Decision[];
  activeDecision: Decision | null;
  notifications: NotificationItem[];
  onSelectDecision: (decision: Decision) => void;
  onOpenCreateModal: () => void;
  onOpenCommandPalette: () => void;
  onSelectView?: (view: NavViewId) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSwitchWorkspace: (workspaceId: number) => void;
  onCreateWorkspace: (name: string) => Promise<void>;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onOpenOnboarding: () => void;
  onOpenMobileMenu?: () => void;
}

export const ExecutiveHeader: React.FC<ExecutiveHeaderProps> = ({
  workspace,
  decisions,
  activeDecision,
  notifications,
  onSelectDecision,
  onOpenCreateModal,
  onOpenCommandPalette,
  onSignIn,
  onSignOut,
  onSwitchWorkspace,
  onCreateWorkspace,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onOpenOnboarding,
  onOpenMobileMenu,
}) => {
  const [currentTime, setCurrentTime] = useState<string>('');
  const [showNotifications, setShowNotifications] = useState<boolean>(false);
  const [showDecisionMenu, setShowDecisionMenu] = useState<boolean>(false);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState<boolean>(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState<string>('');
  const [creatingWs, setCreatingWs] = useState<boolean>(false);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(now.toISOString().replace('T', ' ').substring(0, 19) + ' UTC');
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const initials = workspace.currentUser.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'KR';

  const handleCreateWsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newWorkspaceName.trim().length < 3) return;
    setCreatingWs(true);
    try {
      await onCreateWorkspace(newWorkspaceName.trim());
      setNewWorkspaceName('');
      setShowWorkspaceMenu(false);
    } finally {
      setCreatingWs(false);
    }
  };

  return (
    <header className="h-16 shrink-0 bg-[#111315] border-b border-[#e7e2d9]/10 px-3 sm:px-4 lg:px-6 flex items-center justify-between z-20 relative select-none gap-2 sm:gap-3">
      {/* Left: Mobile Menu, Workspace Switcher & Active Decision Switcher */}
      <div className="flex items-center space-x-2 min-w-0 flex-1">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#e7e2d9] shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}

        {/* Workspace Dropdown */}
        <div className="relative shrink-0 hidden sm:block">
          <button
            onClick={() => {
              setShowWorkspaceMenu(!showWorkspaceMenu);
              setShowDecisionMenu(false);
            }}
            className="flex items-center space-x-1.5 sm:space-x-2 px-2 sm:px-2.5 py-1.5 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-xs transition-colors"
            title="Switch Tenant Workspace"
          >
            <Building2 className="w-3.5 h-3.5 text-[#c0a477] shrink-0" />
            <span className="font-medium text-[#e7e2d9] max-w-[90px] sm:max-w-[140px] truncate">
              {workspace.currentWorkspace}
            </span>
            <ChevronDown className="w-3 h-3 text-[#777e80] shrink-0" />
          </button>

          {showWorkspaceMenu && (
            <div className="absolute left-0 mt-1 w-72 rounded-md bg-[#202326] border border-[#e7e2d9]/15 shadow-2xl py-2 z-50">
              <div className="px-3 py-1 border-b border-[#e7e2d9]/10 flex items-center justify-between text-[10px] font-mono uppercase text-[#777e80]">
                <span>WORKSPACES</span>
                <span className={workspace.isDemoMode ? 'text-[#c0a477]' : 'text-[#667f72]'}>
                  {workspace.isDemoMode ? 'DEMO SANDBOX' : 'CLOUD SQL'}
                </span>
              </div>

              <div className="max-h-52 overflow-y-auto py-1">
                {workspace.workspaceList && workspace.workspaceList.length > 0 ? (
                  workspace.workspaceList.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => {
                        onSwitchWorkspace(ws.id);
                        setShowWorkspaceMenu(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-[#292d30] ${
                        ws.id === workspace.currentWorkspaceId ? 'text-[#c0a477] bg-[#292d30]/60' : 'text-[#e7e2d9]'
                      }`}
                    >
                      <div className="truncate">
                        <div className="font-medium truncate">{ws.name}</div>
                        <div className="text-[10px] mono text-[#777e80] uppercase">{ws.role}</div>
                      </div>
                      {ws.id === workspace.currentWorkspaceId && <Check className="w-3.5 h-3.5 text-[#c0a477]" />}
                    </button>
                  ))
                ) : (
                  <div className="px-3 py-2 text-[11px] text-[#777e80]">
                    Sign in with Google to create or switch persistent organization workspaces.
                  </div>
                )}
              </div>

              {workspace.isAuthenticated && (
                <form onSubmit={handleCreateWsSubmit} className="px-3 pt-2 mt-1 border-t border-[#e7e2d9]/10 flex space-x-1.5">
                  <input
                    type="text"
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    placeholder="New workspace name..."
                    className="flex-1 bg-[#111315] border border-[#e7e2d9]/15 rounded px-2 py-1 text-[11px] text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
                  />
                  <button
                    type="submit"
                    disabled={creatingWs || newWorkspaceName.trim().length < 3}
                    className="px-2.5 py-1 rounded bg-[#c0a477] text-[#111315] font-semibold text-[11px] disabled:opacity-50"
                  >
                    + Add
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        <span className="text-[#777e80]/50 hidden md:inline shrink-0">/</span>

        {/* Active Decision Selector Dropdown */}
        <div className="relative min-w-0 max-w-[210px] xl:max-w-[290px] 2xl:max-w-[360px]">
          <button
            onClick={() => {
              setShowDecisionMenu(!showDecisionMenu);
              setShowWorkspaceMenu(false);
            }}
            className="w-full flex items-center space-x-2 px-2.5 py-1.5 rounded bg-[#202326] hover:bg-[#292d30] border border-[#c0a477]/30 hover:border-[#c0a477] transition-all text-xs min-w-0"
          >
            <span className="mono text-[#c0a477] font-semibold shrink-0">
              {activeDecision ? activeDecision.code : 'NO DECISION'}
            </span>
            <span className="truncate text-[#e7e2d9] hidden md:inline min-w-0">
              {activeDecision ? activeDecision.title : 'Create first decision'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#777e80] shrink-0" />
          </button>

          {showDecisionMenu && (
            <div className="absolute left-0 mt-1 w-72 sm:w-96 rounded-md bg-[#202326] border border-[#e7e2d9]/15 shadow-2xl py-1 z-50">
              <div className="px-3 py-1.5 border-b border-[#e7e2d9]/10 text-[10px] font-mono uppercase tracking-wider text-[#777e80]">
                STRATEGIC DECISIONS ({decisions.length})
              </div>
              <div className="max-h-72 overflow-y-auto">
                {decisions.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-[#777e80] text-center">
                    No decisions in this workspace yet.
                  </div>
                ) : (
                  decisions.map((dec) => (
                    <button
                      key={dec.id}
                      onClick={() => {
                        onSelectDecision(dec);
                        setShowDecisionMenu(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-[#292d30] transition-colors ${
                        activeDecision?.id === dec.id ? 'bg-[#292d30] text-[#c0a477]' : 'text-[#e7e2d9]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="mono font-semibold text-[11px] text-[#c0a477]">{dec.code}</div>
                        <div className="font-medium truncate text-xs">{dec.title}</div>
                      </div>
                      <span className="mono text-[10px] px-1.5 py-0.5 rounded uppercase border border-[#e7e2d9]/10 text-[#777e80] shrink-0">
                        {dec.status}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Clock & Persistence Mode Badge */}
      <div className="hidden xl:flex items-center space-x-2 shrink-0">
        <div className="hidden 2xl:flex items-center space-x-2 text-xs mono text-[#777e80] bg-[#111315] px-2.5 py-1 rounded border border-[#e7e2d9]/5 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-[#c0a477]" />
          <span>{currentTime || 'UTC'}</span>
        </div>

        {workspace.isDemoMode ? (
          <div className="flex items-center space-x-1.5 text-[11px] mono text-[#c0a477] px-2.5 py-1 rounded bg-[#c0a477]/10 border border-[#c0a477]/25 whitespace-nowrap">
            <Database className="w-3 h-3 shrink-0" />
            <span>DEMO SANDBOX</span>
          </div>
        ) : (
          <div className="flex items-center space-x-1.5 text-[11px] mono text-[#667f72] px-2.5 py-1 rounded bg-[#667f72]/10 border border-[#667f72]/20 whitespace-nowrap">
            <Database className="w-3 h-3 shrink-0" />
            <span>POSTGRESQL</span>
          </div>
        )}
      </div>

      {/* Right: Search, Walkthrough, Notifications, Create, Auth */}
      <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
        <button
          onClick={onOpenCommandPalette}
          className="hidden sm:flex items-center space-x-2 px-2.5 py-1.5 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#777e80] hover:text-[#e7e2d9] transition-all text-xs"
          title="Global Search (Cmd+K)"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Search</span>
          <kbd className="mono text-[10px] bg-[#111315] text-[#777e80] px-1.5 py-0.5 rounded border border-[#e7e2d9]/10 hidden sm:inline">
            ⌘K
          </kbd>
        </button>

        <button
          onClick={onOpenOnboarding}
          className="hidden sm:inline-flex p-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#777e80] hover:text-[#c0a477] transition-colors"
          title="Executive Walkthrough Guide"
          aria-label="Open onboarding walkthrough"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* Notifications Bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#777e80] hover:text-[#e7e2d9] transition-colors relative"
            title="Executive Attention Notifications"
            aria-label="Open notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#c85a5a] text-[10px] mono font-bold text-[#111315] flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-md bg-[#202326] border border-[#e7e2d9]/15 shadow-2xl py-2 z-50">
              <div className="px-3 py-1.5 border-b border-[#e7e2d9]/10 flex items-center justify-between">
                <span className="mono text-[10px] uppercase tracking-wider text-[#777e80]">
                  EXECUTIVE ATTENTION ({unreadCount} UNREAD)
                </span>
                {unreadCount > 0 && (
                  <button
                    onClick={onMarkAllNotificationsRead}
                    className="mono text-[10px] text-[#c0a477] hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#e7e2d9]/5 max-h-72 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="p-4 text-xs text-[#777e80] text-center">No executive alerts.</div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => !n.isRead && onMarkNotificationRead(n.id)}
                      className={`p-3 hover:bg-[#292d30] transition-colors cursor-pointer ${
                        n.isRead ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1 gap-2">
                        <div className="font-semibold text-[#e7e2d9] flex items-center space-x-1.5 truncate">
                          {n.type === 'alert' && <AlertTriangle className="w-3.5 h-3.5 text-[#c85a5a] shrink-0" />}
                          {n.type === 'warning' && <AlertTriangle className="w-3.5 h-3.5 text-[#c0a477] shrink-0" />}
                          {n.type === 'success' && <CheckCircle2 className="w-3.5 h-3.5 text-[#667f72] shrink-0" />}
                          {n.type === 'info' && <Info className="w-3.5 h-3.5 text-[#c0a477] shrink-0" />}
                          <span className="truncate">{n.title}</span>
                        </div>
                        <span className="mono text-[10px] text-[#777e80] shrink-0">
                          {n.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#777e80] leading-snug">{n.description}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Create Decision CTA */}
        <button
          onClick={onOpenCreateModal}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs tracking-wide transition-all shadow-md"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span className="hidden md:inline">CREATE DECISION</span>
        </button>

        {/* Auth Button / User Badge */}
        {workspace.isAuthenticated ? (
          <div className="flex items-center space-x-2">
            <div
              className="w-8 h-8 rounded bg-[#292d30] border border-[#c0a477]/40 flex items-center justify-center text-xs font-bold text-[#c0a477]"
              title={`${workspace.currentUser.name} (${workspace.currentUser.email})`}
            >
              {initials}
            </div>
            <button
              onClick={onSignOut}
              className="p-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#777e80] hover:text-[#c85a5a] transition-colors"
              title="Sign Out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={onSignIn}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-[#202326] hover:bg-[#292d30] border border-[#c0a477]/40 text-[#c0a477] font-semibold text-xs transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
};
