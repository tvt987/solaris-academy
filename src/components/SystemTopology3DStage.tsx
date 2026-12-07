import { memo, startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ATRIUM_AST_PROBES,
  inspectAstSecurityProbe,
  type AstPolicyProbeResult,
  type AtriumAstProbePreset,
} from '../engines/astPolicyEngine';
import {
  createAtriumAudioFoley,
  type AtriumAudioFoleyController,
} from '../engines/atriumAudioFoley';
import {
  ATRIUM_TOUR_STOPS,
  createInitialTourState,
  getAtriumTourStop,
  type AtriumGuidedTourState,
} from '../engines/atriumGuidedTour';
import {
  CAMPUS_PHASE_LIST,
  createInitialCampusDirectorState,
  getCampusPhaseSpec,
  selectCampusPhase,
  stepCampusDirector,
  toggleCampusAutoCycle,
  type CampusActivityPhaseId,
  type CampusDirectorState,
} from '../engines/campusActivityDirector';
import type { LevelProgress } from '../engines/progression';
import { STUDIO_EVENTS } from '../engines/studioRuntime';
import {
  DEFAULT_TOPOLOGY_3D_CONFIG,
  RPS_MAX,
  RPS_MIN,
  TRAFFIC_PRESETS,
  computeAutoScaleConfig,
  computeTopologyTelemetry,
  formatCompactRps,
  scaleTierBlades,
  type ChaosMode,
  type NormalizedTopology3DConfig,
  type TopologyTierId,
} from '../engines/systemTopology3dEngine';
import type { AtriumLightingMode } from '../graphics/oxfordAtriumPbrAndShaders';
import type {
  AtriumHoverReadout,
  AtriumViewMode,
  OxfordAtriumStageController,
} from '../graphics/oxfordAtriumStageRuntime';
import type { LearnerState, Locale, WorkspaceTab } from '../types/lms';
import {
  AwardIcon,
  BoltIcon,
  CompassTourIcon,
  LayersIcon,
  NetworkScaleIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  TerminalIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './Icons';

export interface SystemTopology3DStageProps {
  locale: Locale;
  learner: LearnerState;
  levelProgress: LevelProgress;
  dueCardsCount: number;
  totalLessons: number;
  onNavigateTab: (tab: WorkspaceTab) => void;
  onScrollToWorkbench: () => void;
}

const FOUR_STATION_DISPLAY: ReadonlyArray<{
  tierId: TopologyTierId;
  shortEn: string;
  shortVi: string;
  mobileLabel: string;
}> = [
  { tierId: 'edge_cdn', shortEn: 'T1 CDN Prisms', shortVi: 'T1 Lăng Kính CDN', mobileLabel: 'T1 CDN' },
  { tierId: 'api_gateway', shortEn: 'T2 GW Gates', shortVi: 'T2 Cổng API GW', mobileLabel: 'T2 GW' },
  { tierId: 'redis_cache', shortEn: 'T3 Redis Ring', shortVi: 'T3 Vòng Redis', mobileLabel: 'T3 Redis' },
  { tierId: 'sharded_db', shortEn: 'T4 PG Vaults', shortVi: 'T4 Kho PG Shard', mobileLabel: 'T4 PG' },
];

function formatViViolationSummary(raw: string | undefined): string {
  if (!raw) return 'Đã xác thực cây cú pháp AST an toàn';
  if (raw.includes('Import statement blocked')) {
    return raw.replace('Import statement blocked:', 'Đã chặn lệnh import trái phép:');
  }
  if (raw.includes('Dunder attribute access blocked')) {
    return raw.replace('Dunder attribute access blocked:', 'Đã chặn truy cập thuộc tính dunder:');
  }
  if (raw.includes('Dangerous builtin call blocked')) {
    return raw.replace('Dangerous builtin call blocked:', 'Đã chặn hàm hệ thống nguy hiểm:');
  }
  if (raw.includes('Blocked sandbox token')) {
    return raw.replace('Blocked sandbox token:', 'Đã chặn từ khóa vượt quyền sandbox:');
  }
  return `Đã chặn vi phạm chính sách AST: ${raw}`;
}

function scaleTierPlusTwo(
  cfg: NormalizedTopology3DConfig,
  tierId: TopologyTierId,
): NormalizedTopology3DConfig {
  const step1 = scaleTierBlades(cfg, tierId, 1);
  return scaleTierBlades(step1, tierId, 1);
}

export const SystemTopology3DStage = memo(function SystemTopology3DStage({
  locale,
  learner,
  levelProgress,
  dueCardsCount,
  totalLessons,
  onNavigateTab,
  onScrollToWorkbench,
}: SystemTopology3DStageProps) {
  const [config, setConfig] = useState<NormalizedTopology3DConfig>(DEFAULT_TOPOLOGY_3D_CONFIG);
  const [sliderRps, setSliderRps] = useState<number>(DEFAULT_TOPOLOGY_3D_CONFIG.rps);
  const deferredConfig = useDeferredValue(config);
  const [lightingMode, setLightingMode] = useState<AtriumLightingMode>('indigo_scholar');
  const [viewMode, setViewMode] = useState<AtriumViewMode>('atrium_overview');
  const [selectedTier, setSelectedTier] = useState<TopologyTierId>('sharded_db');
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [hoverInfo, setHoverInfo] = useState<AtriumHoverReadout | null>(null);
  const [directorState, setDirectorState] = useState<CampusDirectorState>(() =>
    createInitialCampusDirectorState('lecture_brief', true),
  );
  const [tourState, setTourState] = useState<AtriumGuidedTourState>(() => createInitialTourState());
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);

  const initialProbe = ATRIUM_AST_PROBES[0]!;
  const [activeProbe, setActiveProbe] = useState<AtriumAstProbePreset>(initialProbe);
  const [probeResult, setProbeResult] = useState<AstPolicyProbeResult>(() =>
    inspectAstSecurityProbe(initialProbe.snippet, initialProbe.runtime),
  );
  const [blockedCount, setBlockedCount] = useState<number>(10);
  const [shieldAlertActive, setShieldAlertActive] = useState<boolean>(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const fpsSpanRef = useRef<HTMLSpanElement | null>(null);
  const controllerRef = useRef<OxfordAtriumStageController | null>(null);
  const audioFoleyRef = useRef<AtriumAudioFoleyController | null>(null);
  const rpsScrubTimerRef = useRef<number | null>(null);
  const pendingTourStartRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<CampusActivityPhaseId>(directorState.phase);
  const prevTourStopRef = useRef<number>(-1);

  const telemetry = useMemo(() => computeTopologyTelemetry(deferredConfig), [deferredConfig]);

  const latestSyncRef = useRef({
    telemetry,
    lightingMode,
    viewMode,
    selectedTier,
    paused: simPaused,
    shieldAlertActive,
    activityPhase: directorState.phase,
  });
  latestSyncRef.current = {
    telemetry,
    lightingMode,
    viewMode,
    selectedTier,
    paused: simPaused,
    shieldAlertActive,
    activityPhase: directorState.phase,
  };

  useEffect(() => {
    setSliderRps(config.rps);
  }, [config.rps]);

  // Opt-in Procedural Web Audio Oxford Atrium Foley (0 AudioContext created until user clicks Sound: ON)
  useEffect(() => {
    const foley = createAtriumAudioFoley();
    audioFoleyRef.current = foley;
    return () => {
      foley.dispose();
      audioFoleyRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioFoleyRef.current?.setExternalPaused(simPaused);
  }, [simPaused]);

  // Mount persistent single WebGL2 canvas via lazy dynamic import (keeps Three.js out of T=0 eager bundle!)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let cancelled = false;

    const onToggleSim = () => setSimPaused((p) => !p);
    const onResetCam = () => {
      startTransition(() => setViewMode('atrium_overview'));
      controllerRef.current?.resetCamera();
    };
    window.addEventListener(STUDIO_EVENTS.toggleSim, onToggleSim);
    window.addEventListener(STUDIO_EVENTS.resetCamera, onResetCam);

    void import('../graphics/oxfordAtriumStageRuntime')
      .then((runtimeMod) => {
        if (cancelled) return;
        const ctrl = runtimeMod.mountOxfordAtriumStage({
          container,
          initialTelemetry: latestSyncRef.current.telemetry,
          onPickTier: (tierId) => {
            audioFoleyRef.current?.triggerPageSweep();
            startTransition(() => {
              setSelectedTier(tierId);
              setConfig((prev) => scaleTierPlusTwo(prev, tierId));
            });
          },
          onHoverTier: (hover) => {
            setHoverInfo(hover);
          },
          onTourStateChange: (nextTour) => {
            startTransition(() => {
              setTourState(nextTour);
              if (nextTour.active) {
                const stopSpec = getAtriumTourStop(nextTour.stopIndex);
                if (prevTourStopRef.current !== nextTour.stopIndex) {
                  prevTourStopRef.current = nextTour.stopIndex;
                  audioFoleyRef.current?.triggerTourStop(nextTour.stopIndex);
                  setDirectorState((prev) =>
                    selectCampusPhase(prev, stopSpec.suggestedPhase, { disableAutoCycle: true }),
                  );
                }
              } else {
                prevTourStopRef.current = -1;
              }
            });
          },
        });

        controllerRef.current = ctrl;
        if (ctrl) {
          if (fpsSpanRef.current) {
            ctrl.bindFpsElement(fpsSpanRef.current);
          }
          ctrl.syncState(latestSyncRef.current);
          if (pendingTourStartRef.current !== null) {
            const idx = pendingTourStartRef.current;
            pendingTourStartRef.current = null;
            ctrl.startGuidedTour(idx);
          }
        }
      })
      .catch(() => {
        // Ignore dynamic import failure in non-WebGL test environments
      });

    return () => {
      cancelled = true;
      if (rpsScrubTimerRef.current !== null) {
        window.clearTimeout(rpsScrubTimerRef.current);
      }
      window.removeEventListener(STUDIO_EVENTS.toggleSim, onToggleSim);
      window.removeEventListener(STUDIO_EVENTS.resetCamera, onResetCam);
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Auto-cycle Living Lecture phases cleanly with a single timer (zero periodic re-renders)
  useEffect(() => {
    if (!directorState.autoCycle || simPaused || tourState.active) return;
    const durationSec = getCampusPhaseSpec(directorState.phase).durationSec;
    const timerId = window.setTimeout(() => {
      startTransition(() => {
        setDirectorState((prev) => stepCampusDirector(prev, durationSec));
      });
    }, Math.round(durationSec * 1000));
    return () => {
      window.clearTimeout(timerId);
    };
  }, [directorState.autoCycle, directorState.phase, simPaused, tourState.active]);

  // Play collegiate bell harmonic chord when phase transitions (no-op unless user opted in to audio)
  useEffect(() => {
    if (prevPhaseRef.current !== directorState.phase) {
      prevPhaseRef.current = directorState.phase;
      audioFoleyRef.current?.triggerPhaseChime(directorState.phase);
    }
  }, [directorState.phase]);

  // Sync discrete React state mutations to the persistent 3D Atrium stage (zero rAF setState)
  useEffect(() => {
    controllerRef.current?.syncState({
      telemetry,
      lightingMode,
      viewMode,
      selectedTier,
      paused: simPaused,
      shieldAlertActive,
      activityPhase: directorState.phase,
    });
  }, [
    telemetry,
    lightingMode,
    viewMode,
    selectedTier,
    simPaused,
    shieldAlertActive,
    directorState.phase,
  ]);

  const handleToggleGuidedTour = () => {
    if (tourState.active) {
      controllerRef.current?.stopGuidedTour('user_stop');
      startTransition(() => {
        setTourState((prev) => ({ ...prev, active: false, lastCancelReason: 'user_stop' }));
      });
      return;
    }
    if (simPaused) {
      setSimPaused(false);
    }
    const ctrl = controllerRef.current;
    if (ctrl) {
      ctrl.startGuidedTour(0);
    } else {
      pendingTourStartRef.current = 0;
    }
  };

  const handleJumpToTourStop = (stopIndex: number) => {
    if (simPaused) {
      setSimPaused(false);
    }
    controllerRef.current?.jumpToTourStop(stopIndex);
  };

  const handleToggleAudioFoley = () => {
    const foley = audioFoleyRef.current;
    if (!foley) return;
    const nextOn = foley.toggle();
    setAudioEnabled(nextOn);
  };

  const handleSelectCampusPhase = (phaseId: CampusActivityPhaseId) => {
    startTransition(() => {
      setDirectorState((prev) => selectCampusPhase(prev, phaseId, { disableAutoCycle: true }));
    });
  };

  const handleToggleCampusAutoCycle = () => {
    startTransition(() => {
      setDirectorState((prev) => toggleCampusAutoCycle(prev));
    });
  };

  const handleFireAstProbe = (preset: AtriumAstProbePreset, idx: number) => {
    const res = inspectAstSecurityProbe(preset.snippet, preset.runtime);
    audioFoleyRef.current?.triggerShieldDeflect();
    startTransition(() => {
      setActiveProbe(preset);
      setProbeResult(res);
      setBlockedCount((c) => c + 1);
      setShieldAlertActive(true);
    });
    controllerRef.current?.fireAstProbeRipple(idx);
  };

  const handleRunSurgeAndShieldSimulator = () => {
    const subclassesPreset = ATRIUM_AST_PROBES[1] ?? ATRIUM_AST_PROBES[0]!;
    const res = inspectAstSecurityProbe(subclassesPreset.snippet, subclassesPreset.runtime);
    audioFoleyRef.current?.triggerShieldDeflect();
    startTransition(() => {
      setConfig((prev) => ({
        ...prev,
        rps: 100_000,
        redisEnabled: false,
        chaosMode: 'cache_stampede',
      }));
      setViewMode('shield_surge');
      setActiveProbe(subclassesPreset);
      setProbeResult(res);
      setBlockedCount((c) => c + 1);
      setShieldAlertActive(true);
    });
    controllerRef.current?.fireAstProbeRipple(1);
    window.dispatchEvent(new CustomEvent(STUDIO_EVENTS.mountWorkbench));
  };

  const triggerChaos = (mode: ChaosMode) => {
    audioFoleyRef.current?.triggerPageSweep();
    startTransition(() => {
      setConfig((prev) => ({
        ...prev,
        rps: mode === 'cache_stampede' ? Math.max(prev.rps, 45_000) : Math.max(prev.rps, 32_000),
        redisEnabled: mode === 'cache_stampede' ? false : prev.redisEnabled,
        chaosMode: mode,
      }));
    });
  };

  const handleAutoScale = () => {
    audioFoleyRef.current?.triggerPageSweep();
    startTransition(() => {
      setShieldAlertActive(false);
      setConfig((prev) => computeAutoScaleConfig(prev));
    });
  };

  const hoveredTierTelemetry = hoverInfo ? telemetry.tierMap[hoverInfo.tierId] : null;
  const activePhaseSpec = getCampusPhaseSpec(directorState.phase);
  const activeTourStop = getAtriumTourStop(tourState.stopIndex);
  const isVi = locale === 'vi';

  const lightingLabel =
    lightingMode === 'indigo_scholar'
      ? isVi
        ? 'ATRIUM: INDIGO HỌC THUẬT'
        : 'ATRIUM: INDIGO SCHOLAR'
      : isVi
        ? 'ATRIUM: NẮNG CLERESTORY'
        : 'ATRIUM: CLERESTORY NOON';

  const viewLabel =
    viewMode === 'vault_cutaway'
      ? isVi
        ? 'MẶT CẮT VAULT'
        : 'VAULT CUTAWAY'
      : viewMode === 'shield_surge'
        ? isVi
          ? 'ĐỈNH TẢI + KHIÊN AST'
          : 'SURGE + AST SHIELD'
        : viewMode === 'data_plane'
          ? isVi
            ? 'BUS CÁP QUANG'
            : 'OPTICAL BUS'
          : isVi
            ? 'TOÀN CẢNH 4 TẦNG'
            : '4-TIER OVERVIEW';

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-2.5 sm:px-4">
      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-12">
        {/* ================================================================
            PRIMARY 3D OXFORD DISTRIBUTED ARCHITECTURE ATRIUM (>=65% width, >=596px height)
            ================================================================ */}
        <div
          data-testid="solaris-3d-topology-stage"
          className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#b48a3e]/45 bg-[#192340] shadow-xl lg:col-span-8"
        >
          {/* Top Stage Command Bar (Rule 11 solid architectural fill) */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#b48a3e]/30 bg-[#161f38] px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <NetworkScaleIcon className="h-4 w-4 shrink-0 text-[#d4af62]" />
              <span className="font-code text-[10.5px] font-bold tracking-wider text-[#f5efe4]">
                {isVi ? 'ATRIUM OXFORD · AST' : 'OXFORD ATRIUM · AST'}
              </span>

              {/* Single Unified FPS Pill (Rules 3 & 14: ClientPerfTelemetryGuard) */}
              <div
                data-testid="stage-fps-pill"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#b48a3e]/40 bg-[#0f172a] px-2 py-0.5 font-code text-[10px] font-bold text-[#f5efe4]"
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: simPaused ? '#f59e0b' : '#10b981' }}
                />
                <span ref={fpsSpanRef}>WARMUP | SW</span>
                <button
                  type="button"
                  data-testid="stage-toggle-sim"
                  onClick={() => setSimPaused((p) => !p)}
                  className="ml-0.5 cursor-pointer rounded border border-[#b48a3e]/35 bg-[#1e294b] px-1.5 py-0.5 text-[9px] font-bold text-[#f5efe4] hover:border-[#d4af62]"
                >
                  {simPaused ? (isVi ? 'Chạy' : 'Play') : isVi ? 'Dừng' : 'Pause'}
                </button>
                <button
                  type="button"
                  data-testid="stage-reset-camera"
                  onClick={() => {
                    startTransition(() => setViewMode('atrium_overview'));
                    controllerRef.current?.resetCamera();
                  }}
                  aria-label="Reset 3D view"
                  className="cursor-pointer rounded border border-[#b48a3e]/35 bg-[#1e294b] px-1.5 py-0.5 text-[9px] font-bold text-[#d4af62] hover:border-[#f5efe4]"
                >
                  R
                </button>
              </div>
            </div>

            {/* Lighting, View Mode, Guided Tour & Procedural Foley Controls */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                data-testid="solaris-lighting-toggle"
                onClick={() =>
                  startTransition(() =>
                    setLightingMode((m) =>
                      m === 'indigo_scholar' ? 'clerestory_noon' : 'indigo_scholar',
                    ),
                  )
                }
                aria-label={
                  lightingMode === 'indigo_scholar'
                    ? 'Noon Clerestory Daylight'
                    : 'Indigo Evening Atrium'
                }
                className={`cursor-pointer rounded-md border px-1.5 py-1 font-code text-[10px] font-bold transition ${
                  lightingMode === 'clerestory_noon'
                    ? 'border-[#d4af62] bg-[#b48a3e] text-[#1a120b]'
                    : 'border-[#b48a3e]/45 bg-[#233159] text-[#f5efe4] hover:border-[#d4af62]'
                }`}
              >
                {lightingMode === 'indigo_scholar'
                  ? isVi
                    ? 'Nắng Clerestory'
                    : 'Noon Clerestory'
                  : isVi
                    ? 'Indigo Học Thuật'
                    : 'Indigo Atrium'}
              </button>

              <button
                type="button"
                data-testid="solaris-cam-isometric"
                onClick={() => {
                  controllerRef.current?.stopGuidedTour('view_override');
                  startTransition(() => setViewMode('atrium_overview'));
                }}
                className={`cursor-pointer rounded-md border px-1.5 py-1 font-code text-[10px] font-bold transition ${
                  viewMode === 'atrium_overview' && !tourState.active
                    ? 'border-[#d4af62] bg-[#4a2c20] text-[#f5efe4]'
                    : 'border-[#b48a3e]/30 bg-[#1e294b] text-[#cbd5e1] hover:border-[#d4af62]'
                }`}
              >
                {isVi ? 'Toàn Cảnh' : 'Atrium'}
              </button>

              <button
                type="button"
                data-testid="solaris-view-cutaway"
                aria-label="Vault Cutaway"
                onClick={() => {
                  controllerRef.current?.stopGuidedTour('view_override');
                  startTransition(() =>
                    setViewMode((v) =>
                      v === 'vault_cutaway' ? 'atrium_overview' : 'vault_cutaway',
                    ),
                  );
                }}
                className={`cursor-pointer rounded-md border px-1.5 py-1 font-code text-[10px] font-bold transition ${
                  viewMode === 'vault_cutaway' && !tourState.active
                    ? 'border-[#10b981] bg-[#059669] text-white'
                    : 'border-[#b48a3e]/35 bg-[#1e294b] text-[#f5efe4] hover:border-[#10b981]'
                }`}
              >
                {isVi ? 'Mặt Cắt Kho' : 'Vault Cutaway'}
              </button>

              <button
                type="button"
                data-testid="solaris-cam-data_plane"
                onClick={() => {
                  controllerRef.current?.stopGuidedTour('view_override');
                  startTransition(() => setViewMode('data_plane'));
                }}
                className={`cursor-pointer rounded-md border px-1.5 py-1 font-code text-[10px] font-bold transition ${
                  viewMode === 'data_plane' && !tourState.active
                    ? 'border-[#d4af62] bg-[#4a2c20] text-[#f5efe4]'
                    : 'border-[#b48a3e]/30 bg-[#1e294b] text-[#cbd5e1] hover:border-[#d4af62]'
                }`}
              >
                {isVi ? 'Bus Quang' : 'Bus Rail'}
              </button>

              <button
                type="button"
                data-testid="solaris-guided-tour-toggle"
                aria-pressed={tourState.active}
                onClick={handleToggleGuidedTour}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-1.5 py-1 font-code text-[10px] font-bold transition ${
                  tourState.active
                    ? 'border-[#d4af62] bg-[#b48a3e] text-[#1a120b] shadow-xs'
                    : 'border-[#d4af62]/55 bg-[#233159] text-[#f5efe4] hover:border-[#d4af62]'
                }`}
              >
                <CompassTourIcon className="h-3 w-3 shrink-0" />
                <span>
                  {tourState.active
                    ? isVi
                      ? `Tham Quan ${tourState.stopIndex + 1}/4`
                      : `Tour ${tourState.stopIndex + 1}/4`
                    : isVi
                      ? 'Tham Quan'
                      : 'Tour'}
                </span>
              </button>

              <button
                type="button"
                data-testid="solaris-audio-foley-toggle"
                aria-pressed={audioEnabled}
                onClick={handleToggleAudioFoley}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-1.5 py-1 font-code text-[10px] font-bold transition ${
                  audioEnabled
                    ? 'border-emerald-500/80 bg-[#0d2e24] text-emerald-200'
                    : 'border-[#b48a3e]/35 bg-[#18223d] text-[#cbd5e1] hover:border-[#d4af62] hover:text-[#f5efe4]'
                }`}
              >
                {audioEnabled ? (
                  <VolumeOnIcon className="h-3 w-3 shrink-0 text-emerald-400" />
                ) : (
                  <VolumeOffIcon className="h-3 w-3 shrink-0 text-[#94a3b8]" />
                )}
                <span>
                  {audioEnabled
                    ? isVi
                      ? 'Âm Thanh: BẬT'
                      : 'Sound: ON'
                    : isVi
                      ? 'Âm Thanh: TẮT'
                      : 'Sound: OFF'}
                </span>
              </button>
            </div>
          </div>

          {/* Persistent WebGL2 Canvas Viewport (>= 596px height on desktop) */}
          <div className="relative flex-1">
            <div
              ref={mountRef}
              className="h-[400px] w-full cursor-grab active:cursor-grabbing sm:h-[520px] lg:h-[596px]"
              aria-label="Interactive 3D Oxford Mahogany and Brass 4-Tier Cloud Architecture Atrium"
            />

            {/* Top Stage Status & Active Guided Tour Waypoint Row (Flex wrap prevents overlap at every viewport!) */}
            <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="atrium-hud-status"
                  className="rounded-lg border border-[#b48a3e]/55 bg-[#151e36]/94 px-2.5 py-1 font-code text-[10px] font-bold text-[#f5efe4]"
                >
                  {lightingLabel} · {tourState.active ? activeTourStop.shortLabel[locale].toUpperCase() : viewLabel}
                </span>
                <span
                  className={`rounded-lg border px-2.5 py-1 font-code text-[10px] font-extrabold ${
                    telemetry.overallStatus === 'saturated'
                      ? 'border-red-500/70 bg-[#3b1219]/94 text-red-200'
                      : telemetry.overallStatus === 'elevated'
                        ? 'border-amber-500/70 bg-[#3a2610]/94 text-amber-200'
                        : 'border-emerald-500/70 bg-[#0d2e24]/94 text-emerald-200'
                  }`}
                >
                  P99 {telemetry.endToEndP99Ms.toFixed(1)}ms · 503 {telemetry.dropRate503Pct.toFixed(2)}% · REDIS {telemetry.cacheHitRatioPct}%
                </span>
              </div>

              {tourState.active && (
                <div
                  data-testid="atrium-tour-hud"
                  className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border border-[#d4af62]/75 bg-[#151e36]/95 px-2.5 py-1 font-code text-[10px] text-[#f5efe4] shadow-lg"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4af62]" />
                  <span className="font-bold text-[#f5efe4]">{activeTourStop.title[locale]}</span>
                  <div className="flex items-center gap-0.5">
                    {ATRIUM_TOUR_STOPS.map((stop) => {
                      const current = stop.index === tourState.stopIndex;
                      return (
                        <button
                          key={stop.id}
                          type="button"
                          data-testid={`tour-stop-${stop.code}`}
                          onClick={() => handleJumpToTourStop(stop.index)}
                          aria-label={stop.title[locale]}
                          className={`cursor-pointer rounded border px-1 py-0.5 text-[9px] font-bold transition ${
                            current
                              ? 'border-[#d4af62] bg-[#b48a3e] text-[#1a120b]'
                              : 'border-[#b48a3e]/40 bg-[#1e294b] text-[#cbd5e1] hover:border-[#d4af62]'
                          }`}
                        >
                          {stop.code}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="tour-stop-cancel"
                      onClick={handleToggleGuidedTour}
                      className="ml-0.5 cursor-pointer rounded border border-[#b48a3e]/40 bg-[#233159] px-1.5 py-0.5 text-[9px] font-bold text-[#f5efe4] hover:border-rose-400"
                    >
                      {isVi ? 'Dừng' : 'Stop'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Dynamic 3D Hover Callout (Rule 7: Synchronized live to telemetry, never stale!) */}
            {hoveredTierTelemetry && hoverInfo && (
              <div
                style={{
                  left: `${Math.min(Math.max(12, hoverInfo.screenX + 12), 580)}px`,
                  top: `${Math.min(Math.max(48, hoverInfo.screenY - 28), 490)}px`,
                }}
                className="pointer-events-none absolute z-20 rounded-xl border border-[#d4af62]/70 bg-[#1a1614]/95 px-3 py-2 font-code text-[10px] text-[#f5efe4] shadow-lg"
              >
                <div className="font-bold text-[#d4af62]">
                  {hoveredTierTelemetry.code} · {hoveredTierTelemetry.name[locale]} ({hoveredTierTelemetry.activeNodes}x)
                </div>
                <div className="mt-0.5 text-[#e2e8f0]">
                  CPU {hoveredTierTelemetry.cpuPct.toFixed(0)}% · {formatCompactRps(hoveredTierTelemetry.loadQps)} QPS · +{hoveredTierTelemetry.latencyContributionMs.toFixed(1)}ms
                </div>
                <div className="mt-0.5 text-[9.5px] text-emerald-300">
                  {isVi ? 'Nhấn trực tiếp để nâng +2 bản sao' : 'Click in 3D to scale +2 replicas'}
                </div>
              </div>
            )}

            {/* Bottom-Left 4-Tier Replica Scaling Strip + Bottom-Right Explicit Zoom Controls */}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-1.5">
              <div className="pointer-events-auto flex flex-wrap items-center gap-1">
                {FOUR_STATION_DISPLAY.map((station) => {
                  const tier = telemetry.tierMap[station.tierId];
                  const isSaturated = tier.status === 'saturated';
                  const isOffline = tier.status === 'offline';
                  return (
                    <button
                      key={station.tierId}
                      type="button"
                      data-testid={`solaris-tier-${station.tierId}`}
                      onClick={() => {
                        audioFoleyRef.current?.triggerPageSweep();
                        startTransition(() => {
                          setSelectedTier(station.tierId);
                          setConfig((prev) => scaleTierPlusTwo(prev, station.tierId));
                        });
                      }}
                      className={`cursor-pointer rounded-lg border px-1.5 py-0.5 font-code text-[9.5px] font-bold transition sm:px-2 sm:py-1 sm:text-[10px] ${
                        isSaturated
                          ? 'border-red-400 bg-[#7f1d1d]/95 text-white'
                          : isOffline
                            ? 'border-slate-500 bg-[#1e293b]/95 text-slate-300'
                            : selectedTier === station.tierId
                              ? 'border-[#d4af62] bg-[#4a2c20]/95 text-[#f5efe4]'
                              : 'border-[#b48a3e]/45 bg-[#151e36]/92 text-[#f5efe4] hover:border-[#d4af62]'
                      }`}
                    >
                      <span className="sm:hidden">
                        {station.mobileLabel} {tier.activeNodes}x
                      </span>
                      <span className="hidden sm:inline">
                        {isVi ? station.shortVi : station.shortEn}: {tier.activeNodes}x (+2)
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Rule 12: Explicit +/- Camera Zoom & Ctrl+Scroll Affordance */}
              <div className="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-[#b48a3e]/45 bg-[#151e36]/92 px-1.5 py-0.5 font-code text-[10px] text-[#cbd5e1] sm:px-2 sm:py-1">
                <span className="hidden sm:inline">{isVi ? 'Ctrl+Cuộn' : 'Ctrl+Scroll'}</span>
                <button
                  type="button"
                  aria-label="Zoom in 3D stage"
                  onClick={() => controllerRef.current?.stepZoom(-0.1)}
                  className="cursor-pointer rounded border border-[#b48a3e]/40 bg-[#233159] px-1.5 py-0.5 font-bold text-[#f5efe4] hover:border-[#d4af62]"
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="Zoom out 3D stage"
                  onClick={() => controllerRef.current?.stepZoom(0.1)}
                  className="cursor-pointer rounded border border-[#b48a3e]/40 bg-[#233159] px-1.5 py-0.5 font-bold text-[#f5efe4] hover:border-[#d4af62]"
                >
                  -
                </button>
              </div>
            </div>
          </div>

          {/* Oxford Atrium Living Lecture Bar (Wave 18 Multi-Step Choreography Director) */}
          <div
            data-testid="oxford-living-lecture-bar"
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[#b48a3e]/35 bg-[#121a30] px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: activePhaseSpec.accentHex }}
              />
              <span className="shrink-0 font-code text-[10px] font-bold tracking-wider text-[#d4af62]">
                {isVi ? 'GIẢNG ĐƯỜNG 3D' : 'LIVING LECTURE'}
              </span>
              <span className="hidden truncate font-code text-[10px] text-[#cbd5e1] xl:inline">
                {activePhaseSpec.summary[locale]}
              </span>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {CAMPUS_PHASE_LIST.map((spec) => {
                const isActive = directorState.phase === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    data-testid={`campus-phase-${spec.id}`}
                    aria-pressed={isActive}
                    onClick={() => handleSelectCampusPhase(spec.id)}
                    className={`cursor-pointer rounded-md border px-2 py-1 font-code text-[10px] font-bold transition ${
                      isActive
                        ? 'border-[#d4af62] bg-[#4a2c20] text-[#f5efe4] shadow-sm'
                        : 'border-[#b48a3e]/35 bg-[#1b2645] text-[#cbd5e1] hover:border-[#d4af62] hover:text-[#f5efe4]'
                    }`}
                  >
                    <span className="mr-1 text-[#d4af62]">{spec.stepNumber}.</span>
                    <span>{spec.label[locale]}</span>
                  </button>
                );
              })}

              <button
                type="button"
                data-testid="campus-autocycle-toggle"
                aria-pressed={directorState.autoCycle}
                onClick={handleToggleCampusAutoCycle}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 font-code text-[10px] font-bold transition ${
                  directorState.autoCycle
                    ? 'border-emerald-500/70 bg-[#0d2e24] text-emerald-200'
                    : 'border-[#b48a3e]/30 bg-[#18223d] text-[#94a3b8] hover:border-[#d4af62] hover:text-[#f5efe4]'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: directorState.autoCycle ? '#10b981' : '#64748b',
                  }}
                />
                <span>{isVi ? 'Tự Động' : 'Auto-Cycle'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ================================================================
            DOCKED OXFORD MAHOGANY & PARCHMENT LAB DRAWER (<=34% width)
            ================================================================ */}
        <aside className="sol-card flex flex-col justify-between rounded-2xl border border-[#b48a3e]/40 p-4 lg:col-span-4">
          <div className="space-y-3.5">
            {/* Compact Oxford Editorial Identity */}
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#b48a3e]/45 bg-[#4a2c20] px-2.5 py-0.5 font-code text-[10px] font-bold text-[#f5efe4]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>
                  {isVi
                    ? 'SOLARIS v5.0 · SA BÀN CLOUD & AST ZERO-EVAL'
                    : 'SOLARIS v5.0 · 4-TIER CLOUD & ZERO-EVAL AST'}
                </span>
              </div>
              <h1 className="font-editorial mt-2 text-2xl font-bold leading-tight tracking-tight text-[var(--sol-text)] sm:text-[26px]">
                {isVi
                  ? 'Làm Chủ Hệ Thống Phân Tán & Bảo Mật AST.'
                  : 'Master Distributed Systems & Zero-Eval AST.'}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--sol-text-secondary)]">
                {isVi
                  ? `6 lộ trình chuyên sâu (${totalLessons} bài), định cỡ FAANG, trình chấm AST không dùng eval, lặp SM-2 và chứng chỉ A4 HMAC.`
                  : `Six production tracks (${totalLessons} modules), FAANG capacity sizing, bounded AST code grading, SM-2 retention, and HMAC A4 credentials.`}
              </p>
            </div>

            {/* Primary 1-Click Surge + AST Shield Simulator (Phase 3 Auto-Discovery Target) */}
            <button
              type="button"
              data-testid="solaris-simulator-surge"
              onClick={handleRunSurgeAndShieldSimulator}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#b48a3e] bg-[#4a2c20] px-3.5 py-2.5 text-left font-code text-[11px] font-bold text-[#f5efe4] shadow-md transition hover:bg-[#5c3828]"
            >
              <span className="inline-flex items-center gap-1.5">
                <BoltIcon className="h-4 w-4 shrink-0 text-[#d4af62]" />
                <span>
                  {isVi
                    ? 'Mô Phỏng: Đỉnh 100K + Khiên AST'
                    : 'Simulator: 100K Surge + AST Shield'}
                </span>
              </span>
              <span className="rounded bg-[#b48a3e]/25 px-1.5 py-0.5 text-[9.5px] text-[#f5efe4]">
                {isVi ? 'TRỰC TIẾP 3D' : 'LIVE 3D'}
              </span>
            </button>

            {/* Incoming Traffic RPS Scrubber */}
            <div className="rounded-xl border border-[var(--sol-border-strong)] bg-[var(--sol-elevated)] p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
                <span className="font-bold text-[var(--sol-text)]">
                  {isVi ? 'Tải Truy Cập' : 'Traffic Load'}:{' '}
                  <span className="font-code text-[#8b5e1a] dark:text-[#d4af62]">
                    {formatCompactRps(sliderRps)} RPS
                  </span>
                </span>
                <div className="flex flex-wrap gap-1">
                  {Object.values(TRAFFIC_PRESETS).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        audioFoleyRef.current?.triggerPageSweep();
                        setSliderRps(preset.rps);
                        startTransition(() => setConfig((prev) => ({ ...prev, rps: preset.rps })));
                      }}
                      className={`cursor-pointer rounded border px-1.5 py-0.5 font-code text-[10px] font-bold transition ${
                        sliderRps === preset.rps
                          ? 'border-[#4a2c20] bg-[#4a2c20] text-[#f5efe4]'
                          : 'border-[var(--sol-border-strong)] bg-[var(--sol-surface)] text-[var(--sol-text-secondary)]'
                      }`}
                    >
                      {formatCompactRps(preset.rps)}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="range"
                min={RPS_MIN}
                max={RPS_MAX}
                step={1_000}
                value={sliderRps}
                onChange={(e) => {
                  const nextRps = Number(e.target.value);
                  setSliderRps(nextRps);
                  if (rpsScrubTimerRef.current !== null) {
                    window.clearTimeout(rpsScrubTimerRef.current);
                  }
                  rpsScrubTimerRef.current = window.setTimeout(() => {
                    rpsScrubTimerRef.current = null;
                    startTransition(() => setConfig((prev) => ({ ...prev, rps: nextRps })));
                  }, 36);
                }}
                aria-label="Incoming requests per second"
                className="h-2 w-full cursor-pointer accent-[#4a2c20]"
              />

              {/* Chaos & Auto-Scale Row */}
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="solaris-chaos-stampede"
                  onClick={() => triggerChaos('cache_stampede')}
                  className={`cursor-pointer rounded-lg border px-2 py-1.5 font-code text-[10px] font-bold transition ${
                    config.chaosMode === 'cache_stampede'
                      ? 'border-red-600 bg-red-700 text-white'
                      : 'border-red-700/35 bg-red-600/10 text-red-800 dark:text-red-300'
                  }`}
                >
                  {isVi ? 'Sập Cache' : 'Stampede'}
                </button>
                <button
                  type="button"
                  data-testid="solaris-chaos-dbfailover"
                  onClick={() => triggerChaos('db_failover')}
                  className={`cursor-pointer rounded-lg border px-2 py-1.5 font-code text-[10px] font-bold transition ${
                    config.chaosMode === 'db_failover'
                      ? 'border-amber-600 bg-amber-700 text-white'
                      : 'border-amber-700/35 bg-amber-600/10 text-amber-900 dark:text-amber-300'
                  }`}
                >
                  {isVi ? 'Lỗi DB' : 'DB Failover'}
                </button>
                <button
                  type="button"
                  data-testid="solaris-autoscale-btn"
                  onClick={handleAutoScale}
                  className="cursor-pointer rounded-lg bg-emerald-700 px-2 py-1.5 font-code text-[10px] font-extrabold text-white transition hover:bg-emerald-800"
                >
                  {isVi ? 'Tự Co Giãn' : 'Auto-Scale'}
                </button>
              </div>
            </div>

            {/* Interactive Zero-Eval AST Security Shield Probes */}
            <div className="rounded-xl border border-[var(--sol-border-strong)] bg-[var(--sol-elevated)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-code text-[10.5px] font-bold text-[var(--sol-text)]">
                  <ShieldAlertIcon className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    {isVi ? 'KHIÊN BẢO MẬT AST ZERO-EVAL' : 'ZERO-EVAL AST SHIELD PROBES'}
                  </span>
                </span>
                <span className="font-code text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  {blockedCount} {isVi ? 'đã chặn' : 'blocked'}
                </span>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {ATRIUM_AST_PROBES.map((probe, idx) => {
                  const isSel = activeProbe.id === probe.id;
                  return (
                    <button
                      key={probe.id}
                      type="button"
                      data-testid={`ast-probe-${probe.id}`}
                      onClick={() => handleFireAstProbe(probe, idx)}
                      className={`cursor-pointer rounded-lg border px-2 py-1.5 text-left font-code text-[10px] font-bold transition ${
                        isSel
                          ? 'border-[#1e294b] bg-[#1e294b] text-[#f5efe4] dark:border-[#d4af62]'
                          : 'border-[var(--sol-border-strong)] bg-[var(--sol-surface)] text-[var(--sol-text)] hover:border-[#b48a3e]'
                      }`}
                    >
                      {probe.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 rounded-lg border border-emerald-700/35 bg-[#121a2f] px-2.5 py-2 font-code text-[10px] text-[#f5efe4]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-rose-300">
                    HTTP {probeResult.httpStatus} · {probeResult.code}
                  </span>
                  <span className="text-emerald-300">{isVi ? 'ĐÃ CHẶN' : 'DEFLECTED'}</span>
                </div>
                <div className="mt-0.5 text-[9.5px] leading-snug text-slate-300">
                  {isVi
                    ? formatViViolationSummary(probeResult.violations[0])
                    : (probeResult.violations[0] ?? 'Static AST policy verified')}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Learner Telemetry & Deep Workbench Actions */}
          <div className="mt-3 space-y-2 border-t border-[var(--sol-border)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 font-code text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--sol-text)]">
                <span className="rounded bg-[#1e294b] px-1.5 py-0.5 text-[10px] text-[#f5efe4]">
                  LV.{levelProgress.level}
                </span>
                <span>{levelProgress.currentXp} XP</span>
              </span>
              <span className="inline-flex items-center gap-2 text-[var(--sol-text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <LayersIcon className="h-3.5 w-3.5 text-[#b48a3e]" />
                  {dueCardsCount} SM-2
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <ShieldCheckIcon className="h-3.5 w-3.5" />
                  {learner.solvedChallenges.length}/6 AST
                </span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="hero-sandbox-cta"
                onClick={() => onNavigateTab('sandbox')}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#1e294b] px-2 py-2 text-[11px] font-bold text-[#f5efe4] hover:bg-[#2a3a64]"
              >
                <TerminalIcon className="h-3.5 w-3.5 shrink-0 text-[#d4af62]" />
                <span>{isVi ? 'Phòng Code' : 'Code Lab'}</span>
              </button>
              <button
                type="button"
                data-testid="hero-system-design-cta"
                onClick={() => onNavigateTab('system-design')}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] px-2 py-2 text-[11px] font-bold text-[var(--sol-text)] hover:border-[#b48a3e]"
              >
                <span>{isVi ? 'Định Cỡ' : 'Sizing'}</span>
              </button>
              <button
                type="button"
                onClick={onScrollToWorkbench}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] px-2 py-2 text-[11px] font-bold text-[var(--sol-text)] hover:border-emerald-700"
              >
                <AwardIcon className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span>{isVi ? '6 Khóa' : '6 Tracks'}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
});

export default SystemTopology3DStage;
