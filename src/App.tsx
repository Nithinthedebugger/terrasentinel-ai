import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  Eye,
  Globe2,
  Layers,
  Menu,
  Play,
  Settings,
  ShieldAlert,
  Square,
  Truck,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TerraLogo } from './components/TerraLogo';
import { SCENARIOS } from './data/scenarios';
import { useTerraSentinelState } from './hooks/useTerraSentinelState';
import { AgentOrchestratorPage } from './pages/AgentOrchestratorPage';
import { CommandCentrePage } from './pages/CommandCentrePage';
import { DigitalTwinPage } from './pages/DigitalTwinPage';
import { GeospatialIntelligencePage } from './pages/GeospatialIntelligencePage';
import { ReportsExportsPage } from './pages/ReportsExportsPage';
import { ResourcePlannerPage } from './pages/ResourcePlannerPage';
import { RiskPrioritisationPage } from './pages/RiskPrioritisationPage';
import { SystemSettingsPage } from './pages/SystemSettingsPage';
import { VisionIntelligencePage } from './pages/VisionIntelligencePage';
import type { AppSectionId, ScenarioDataset } from './types/domain';

const NAV_ITEMS: Array<{
  id: AppSectionId;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'command-centre', label: 'Command Centre', icon: Activity },
  { id: 'vision-intelligence', label: 'Vision Intelligence', icon: Eye },
  { id: 'geospatial-intelligence', label: 'Geospatial Intelligence', icon: Globe2 },
  { id: 'agent-orchestrator', label: 'AI Agent Orchestrator', icon: Cpu },
  { id: 'risk-prioritisation', label: 'Risk Prioritisation', icon: ShieldAlert },
  { id: 'resource-planner', label: 'Resource Planner', icon: Truck },
  { id: 'digital-twin', label: 'Disaster Digital Twin', icon: Layers },
  { id: 'reports-exports', label: 'Reports and Exports', icon: Download },
  { id: 'system-settings', label: 'System Settings', icon: Settings },
];

export default function App() {
  const state = useTerraSentinelState();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileToggleBtnRef = useRef<HTMLButtonElement | null>(null);

  const hasUploadedOverrides = Boolean(
    state.uploadedMedia.image ||
      state.uploadedMedia.preDisasterImage ||
      state.uploadedMedia.video ||
      state.uploadedDetections ||
      state.intrinsicsOverride !== undefined ||
      state.poseOverride !== undefined ||
      state.uploadedGeoPoints.length > 0
  );

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileNavOpen(false);
        mobileToggleBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileNavOpen]);

  const handleSelectNav = (id: AppSectionId) => {
    state.setActiveSection(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-[#F8FAFC] flex flex-col">
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>

      {/* Accessible live status announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {state.liveAnnouncement}
      </div>

      {/* Top Command Header */}
      <header className="sticky top-0 z-40 bg-[#070B14]/95 backdrop-blur border-b border-slate-800 px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            ref={mobileToggleBtnRef}
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileNavOpen}
            className="lg:hidden p-2 min-w-[36px] min-h-[36px] rounded-lg border border-slate-500 text-[#CBD5E1] hover:text-[#F8FAFC]"
          >
            {mobileNavOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          <TerraLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
          <div className="min-w-0 overflow-hidden">
            <span className="font-display font-bold text-sm sm:text-base tracking-tight text-[#F8FAFC] whitespace-nowrap block truncate">
              TerraSentinel AI
            </span>
            <span className="text-[11px] text-[#CBD5E1] hidden sm:block whitespace-nowrap">
              Observe. Understand. Protect.
            </span>
          </div>
        </div>

        {/* Scenario, Mode & Primary Pipeline Trigger */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <label htmlFor="header-scenario-select" className="sr-only">
              Select disaster scenario
            </label>
            <select
              id="header-scenario-select"
              value={state.scenarioId}
              onChange={(e) => state.setScenarioId(e.target.value as ScenarioDataset['id'])}
              className="bg-[#101827] border border-slate-500 rounded-lg px-3 py-1.5 min-h-[36px] text-xs text-[#F8FAFC] max-w-[330px]"
            >
              {SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.code}: {sc.name}
                </option>
              ))}
            </select>
          </div>

          <div
            className="hidden sm:flex items-center rounded-lg bg-[#101827] border border-slate-600 p-0.5 text-xs"
            role="group"
            aria-label="Analysis execution mode"
          >
            <button
              type="button"
              aria-pressed={state.mode === 'demonstration'}
              onClick={() => state.setMode('demonstration')}
              className={`px-2.5 py-1 min-h-[30px] rounded-md font-medium whitespace-nowrap transition-colors ${
                state.mode === 'demonstration'
                  ? 'bg-[#14B8A6] text-[#070B14] font-semibold'
                  : 'text-[#CBD5E1] hover:text-[#F8FAFC]'
              }`}
            >
              Demo Mode
            </button>
            <button
              type="button"
              aria-pressed={state.mode === 'live'}
              onClick={() => state.setMode('live')}
              className={`px-2.5 py-1 min-h-[30px] rounded-md font-medium whitespace-nowrap transition-colors ${
                state.mode === 'live'
                  ? 'bg-[#00D9FF] text-[#070B14] font-semibold'
                  : 'text-[#CBD5E1] hover:text-[#F8FAFC]'
              }`}
            >
              Live Mode
            </button>
          </div>

          {state.isRunning ? (
            <button
              type="button"
              onClick={state.cancelPipeline}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[36px] rounded-lg bg-[#F87171] text-[#070B14] text-xs font-bold whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={state.runPipeline}
              aria-label="Run Intelligence Pipeline"
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[36px] rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF] transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="sm:hidden">Run Pipeline</span>
              <span className="hidden sm:inline">Run Intelligence Pipeline</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Collapsible Sidebar Navigation */}
        <aside
          aria-label="Primary application navigation"
          className={`${
            mobileNavOpen ? 'fixed inset-y-16 left-0 z-30 flex' : 'hidden'
          } lg:static lg:flex flex-col bg-[#101827] border-r border-slate-800 transition-all shrink-0 ${
            state.sidebarCollapsed ? 'w-64 lg:w-16' : 'w-64'
          }`}
        >
          <div className="p-3 border-b border-slate-800 md:hidden">
            <label htmlFor="mobile-scenario-select" className="block text-[11px] text-[#CBD5E1] mb-1">
              Active Scenario
            </label>
            <select
              id="mobile-scenario-select"
              value={state.scenarioId}
              onChange={(e) => state.setScenarioId(e.target.value as ScenarioDataset['id'])}
              className="w-full bg-[#070B14] border border-slate-500 rounded-lg px-2.5 py-1.5 min-h-[34px] text-xs text-[#F8FAFC]"
            >
              {SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.code}: {sc.name}
                </option>
              ))}
            </select>
          </div>

          <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = state.activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#00D9FF]/15 text-[#00D9FF] border border-[#00D9FF]/40'
                      : 'text-[#CBD5E1] hover:bg-slate-800/60 hover:text-[#F8FAFC] border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {!state.sidebarCollapsed && (
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center justify-between p-3 border-t border-slate-800">
            {!state.sidebarCollapsed && (
              <span className="text-[11px] text-[#CBD5E1] flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-[#14B8A6]" aria-hidden="true" />
                <span>5-Agent EO Suite</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => state.setSidebarCollapsed((c) => !c)}
              aria-label={state.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md border border-slate-500 text-[#CBD5E1] hover:text-[#F8FAFC] ml-auto"
            >
              {state.sidebarCollapsed ? (
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </aside>

        {/* Main Content Viewport wrapped in ErrorBoundary */}
        <main id="main-content" className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-[1400px] mx-auto">
            <ErrorBoundary resetKey={state.activeSection}>
              {state.activeSection === 'command-centre' && (
                <CommandCentrePage
                  scenario={state.scenario}
                  mode={state.mode}
                  pipelineOutput={state.pipelineOutput}
                  agentTrace={state.agentTrace}
                  isRunning={state.isRunning}
                  pipelineError={state.pipelineError}
                  onCancelPipeline={state.cancelPipeline}
                  selectedDetectionId={state.selectedDetectionId}
                  onSelectDetection={state.setSelectedDetectionId}
                  enableOnlineTiles={state.enableOnlineTiles}
                  uploadedGeoPoints={state.uploadedGeoPoints}
                  onNavigate={state.setActiveSection}
                />
              )}

              {state.activeSection === 'vision-intelligence' && (
                <VisionIntelligencePage
                  scenario={state.scenario}
                  mode={state.mode}
                  detections={state.pipelineOutput?.detections ?? []}
                  uploadedMedia={state.uploadedMedia}
                  onSelectVideoFrame={state.setActiveVideoFrameIdx}
                  selectedDetectionId={state.selectedDetectionId}
                  onSelectDetection={state.setSelectedDetectionId}
                  selectedModality={state.selectedModality}
                  onSelectModality={state.setSelectedModality}
                  userConsentedToExternalAi={state.userConsentedToExternalAi}
                  onToggleConsent={state.setUserConsentedToExternalAi}
                  onFileUpload={state.handleFileUpload}
                  onUploadPreDisasterImage={state.handlePreDisasterUpload}
                  onClearPreDisasterImage={state.clearPreDisasterImage}
                  onClearOverrides={state.clearUploadedOverrides}
                  uploadStatusMsg={state.uploadStatusMsg}
                  uploadErrorMsg={state.uploadErrorMsg}
                  hasUploadedOverrides={hasUploadedOverrides}
                  isExtractingMedia={state.isExtractingMedia}
                  onCancelMediaExtraction={state.cancelMediaExtraction}
                  onRunPipeline={state.runPipeline}
                />
              )}

              {state.activeSection === 'geospatial-intelligence' && (
                <GeospatialIntelligencePage
                  scenario={state.scenario}
                  pipelineOutput={state.pipelineOutput}
                  selectedDetectionId={state.selectedDetectionId}
                  onSelectDetection={state.setSelectedDetectionId}
                  enableOnlineTiles={state.enableOnlineTiles}
                  uploadedGeoPoints={state.uploadedGeoPoints}
                />
              )}

              {state.activeSection === 'agent-orchestrator' && (
                <AgentOrchestratorPage
                  agentTrace={state.agentTrace}
                  pipelineOutput={state.pipelineOutput}
                  isRunning={state.isRunning}
                  pipelineError={state.pipelineError}
                  onRunPipeline={state.runPipeline}
                  onCancelPipeline={state.cancelPipeline}
                />
              )}

              {state.activeSection === 'risk-prioritisation' && (
                <RiskPrioritisationPage
                  priorityZones={state.pipelineOutput?.priority_zones ?? []}
                  weights={state.priorityWeights}
                  onChangeWeights={state.setPriorityWeights}
                />
              )}

              {state.activeSection === 'resource-planner' && (
                <ResourcePlannerPage
                  plan={state.pipelineOutput?.resource_deployment_plan ?? null}
                  onSetApproval={state.setAllocationApproval}
                />
              )}

              {state.activeSection === 'digital-twin' && (
                <DigitalTwinPage
                  scenario={state.scenario}
                  params={state.digitalTwinParams}
                  onChangeParams={state.setDigitalTwinParams}
                  onResetParams={state.resetDigitalTwinParams}
                  comparison={state.digitalTwinComparison}
                />
              )}

              {state.activeSection === 'reports-exports' && (
                <ReportsExportsPage
                  scenario={state.scenario}
                  pipelineOutput={state.pipelineOutput}
                  digitalTwinParams={state.digitalTwinParams}
                  digitalTwinComparison={state.digitalTwinComparison}
                />
              )}

              {state.activeSection === 'system-settings' && (
                <SystemSettingsPage
                  mode={state.mode}
                  onChangeMode={state.setMode}
                  serverGeminiConfigured={state.serverGeminiConfigured}
                  videoIntervalSec={state.videoIntervalSec}
                  onChangeVideoInterval={state.setVideoIntervalSec}
                  maxVideoFrames={state.maxVideoFrames}
                  onChangeMaxVideoFrames={state.setMaxVideoFrames}
                  maxImageDimension={state.maxImageDimension}
                  onChangeMaxImageDimension={state.setMaxImageDimension}
                  enableOnlineTiles={state.enableOnlineTiles}
                  onToggleOnlineTiles={state.setEnableOnlineTiles}
                  scenario={state.scenario}
                />
              )}
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
