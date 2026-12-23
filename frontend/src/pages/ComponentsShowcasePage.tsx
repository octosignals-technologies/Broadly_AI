import { useState } from "react";
import { Activity, Archive, Check, Copy, FileText, Headphones, Mic, Plus, Radio, Search, Sparkles, Trash2 } from "lucide-react";
import {
  ActionMenu,
  Alert,
  AudioPreviewCard,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ConfirmModal,
  createPresetDateRange,
  DataTable,
  DateRangePicker,
  DateRangeValue,
  DonutChart,
  Dropdown,
  EmptyState,
  HorizontalBarList,
  InlineLoader,
  Input,
  MeterBar,
  MetricStatCard,
  MiniTrendChart,
  Modal,
  PageLoader,
  Pagination,
  Select,
  Skeleton,
  Spinner,
  Textarea,
  useToast,
} from "@/components/ui";
import { LANGUAGE_OPTIONS, SupportedLanguage } from "@/lib/api";
import { estimateReadingDurationSeconds } from "@/lib/malayalam";

export function ComponentsShowcasePage() {
  const { toast } = useToast();

  const [loadingDemo, setLoadingDemo] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [showOverlayLoader, setShowOverlayLoader] = useState(false);
  const [showAlert, setShowAlert] = useState(true);

  const [language, setLanguage] = useState<SupportedLanguage>("ml");
  const [selectedVoice, setSelectedVoice] = useState("ml-meera-rj");
  const [selectedMode, setSelectedMode] = useState("rj");
  const [tableMode, setTableMode] = useState<"data" | "loading" | "empty">("data");
  const [standalonePage, setStandalonePage] = useState(2);
  const [standalonePageSize, setStandalonePageSize] = useState(10);
  const [demoRange, setDemoRange] = useState<DateRangeValue>(() =>
    createPresetDateRange(14, "Last 14 days")
  );
  const [scriptText, setScriptText] = useState(
    "നമസ്കാരം പ്രിയ ശ്രോതാക്കളെ! ഇന്ന് വൈകുന്നേരം 5 മണിക്ക് നമ്മുടെ സ്പെഷ്യൽ പ്രോഗ്രാം മിസ്സ് ചെയ്യരുത്."
  );

  const sampleScripts = [
    {
      id: "scr-1",
      title: "മോർണിംഗ് ഡ്രൈവ് — ട്രാഫിക് അപ്ഡേറ്റ്",
      program: "Kochi Morning Drive",
      language: "ml" as const,
      status: "approved" as const,
      durationSec: 42,
    },
    {
      id: "scr-2",
      title: "Evening Tech & Campus Roundup",
      program: "Youth Connect 98.3",
      language: "en" as const,
      status: "review" as const,
      durationSec: 65,
    },
    {
      id: "scr-3",
      title: "മഴക്കാല ജാഗ്രതാ നിർദ്ദേശം",
      program: "City Info Desk",
      language: "ml" as const,
      status: "generated" as const,
      durationSec: 30,
    },
    {
      id: "scr-4",
      title: "Weekend Heritage Walk Promo",
      program: "Fort Kochi Specials",
      language: "en" as const,
      status: "approved" as const,
      durationSec: 25,
    },
    {
      id: "scr-5",
      title: "സായാഹ്ന സംഗീത വിരുന്ന്",
      program: "Evening Melodies",
      language: "ml" as const,
      status: "generated" as const,
      durationSec: 50,
    },
  ];

  const triggerLoadingButton = () => {
    setLoadingDemo(true);
    window.setTimeout(() => {
      setLoadingDemo(false);
      toast({
        title: "Draft generated",
        description: "Simulated async action completed.",
        variant: "success",
      });
    }, 1200);
  };

  const triggerOverlayLoader = () => {
    setShowOverlayLoader(true);
    window.setTimeout(() => setShowOverlayLoader(false), 1400);
  };

  const handleConfirmDelete = () => {
    setConfirmLoading(true);
    window.setTimeout(() => {
      setConfirmLoading(false);
      setConfirmOpen(false);
      toast({
        title: "Script archived",
        description: "Confirmed via ConfirmModal.",
        variant: "warning",
      });
    }, 900);
  };

  return (
    <div className="min-h-screen bg-[#131417] px-4 py-8 text-zinc-100 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="border-b border-white/[0.06] pb-4">
          <div className="flex items-center gap-2">
            <Badge variant="neutral">Design System</Badge>
            <Badge variant="brand">Smoked Studio Dark</Badge>
          </div>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-zinc-100">
            UI Components Showcase
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Interactive reference for loaders, modals, alerts, searchable dropdowns, tables, and broadcast cards.
          </p>
        </div>

        {/* 1. Buttons */}
        <Card>
          <CardHeader>
            <CardTitle>Buttons & Async Loading States</CardTitle>
            <CardDescription>High-contrast matte studio buttons with built-in loading spinners.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary" leftIcon={<Sparkles className="h-3.5 w-3.5" />}>
                Primary Action
              </Button>
              <Button variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Secondary
              </Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger" leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
                Danger
              </Button>
              <Button loading={loadingDemo} onClick={triggerLoadingButton}>
                {loadingDemo ? "Generating..." : "Test Async Loader"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
              <Button
                size="icon"
                variant="secondary"
                title="Icon action"
                aria-label="Icon action"
                leftIcon={<Mic className="h-3.5 w-3.5" />}
              />
              <Button
                size="icon"
                variant="ghost"
                title="Delete icon action"
                aria-label="Delete icon action"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              />
              <Button disabled>Disabled</Button>
            </div>
          </CardContent>
        </Card>

        {/* 2. Alerts & Toasts */}
        <Card>
          <CardHeader>
            <CardTitle>Alerts & Toast Notifications</CardTitle>
            <CardDescription>Inline feedback banners and non-blocking toast messages.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {showAlert && (
              <Alert variant="info" title="AI Draft Notice" onDismiss={() => setShowAlert(false)}>
                AI-generated Malayalam and English scripts are marked as drafts until reviewed by a Station Admin.
              </Alert>
            )}
            <Alert variant="success" title="Revision Approved">
              Revision v3 is approved and ready for Voice Studio generation.
            </Alert>
            <Alert variant="warning" title="Approval Required">
              This station requires human approval before generating broadcast audio.
            </Alert>
            <Alert
              variant="error"
              title="TTS Provider Timeout"
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toast({ title: "Retry queued", description: "Job #4821 re-submitted.", variant: "info" })}
                >
                  Retry Generation
                </Button>
              }
            >
              External TTS provider timed out. Retrying will not create duplicate billing records.
            </Alert>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => toast({ title: "Info Toast", description: "Station synced.", variant: "info" })}
              >
                Info Toast
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => toast({ title: "Saved!", description: "Script revision v4 saved.", variant: "success" })}
              >
                Success Toast
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => toast({ title: "Quota Warning", description: "85% monthly TTS minutes used.", variant: "warning" })}
              >
                Warning Toast
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => toast({ title: "Action Blocked", description: "Self-approval is disabled for this station.", variant: "error" })}
              >
                Error Toast
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 3. Loaders & Skeletons */}
        <Card>
          <CardHeader>
            <CardTitle>Loaders, Spinners & Skeletons</CardTitle>
            <CardDescription>Consistent loading feedback for async actions, tables, and TTS jobs.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-5">
              <Spinner size="sm" />
              <Spinner size="md" />
              <Spinner size="lg" />
              <InlineLoader label="Generating Malayalam audio..." />
              <Button size="sm" variant="outline" onClick={triggerOverlayLoader}>
                Preview PageLoader Overlay (1.4s)
              </Button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-white/[0.07] p-4">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-2/3" />
              </div>
              <div className="space-y-2 rounded-lg border border-white/[0.07] p-4">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-9 w-full" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4. Modals */}
        <Card>
          <CardHeader>
            <CardTitle>Modals & Confirmation Dialogs</CardTitle>
            <CardDescription>Accessible Escape-key and backdrop-dismissible dialogs.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2.5">
            <Button onClick={() => setModalOpen(true)}>Open Form Modal</Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Open Confirm Modal
            </Button>
          </CardContent>
        </Card>

        {/* 5. Form Controls, Custom Searchable Dropdown & Malayalam Typography */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Form Inputs, Custom Searchable Dropdown & Malayalam Typography</CardTitle>
              <CardDescription>Validated inputs with Noto Sans Malayalam line-height protection.</CardDescription>
            </div>
            <Badge variant="brand">
              Est. Duration: ~{estimateReadingDurationSeconds(scriptText, language)}s
            </Badge>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Input
              label="Search Scripts"
              placeholder="Search by show or topic..."
              leftAddon={<Search className="h-4 w-4" />}
            />
            <Input
              label="Program Name (Validation Error Demo)"
              defaultValue="AB"
              error="Program title must be at least 3 characters."
            />
            <Select
              label="Broadcast Language (Native Select)"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              options={LANGUAGE_OPTIONS.map((l) => ({
                value: l.value,
                label: l.label,
              }))}
            />
            <Input
              label="Target On-Air Slot"
              defaultValue="08:00 AM — Morning Drive"
              hint="Shown on script revision metadata."
            />
            <div className="md:col-span-2">
              <Textarea
                label="Script Content (Malayalam + English)"
                rows={3}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
              />
            </div>
            <Dropdown
              label="Custom Searchable Dropdown (Voice Preset)"
              searchable
              clearable
              searchPlaceholder="Search voice, language, or style..."
              placeholder="Choose a voice preset..."
              value={selectedVoice}
              onChange={setSelectedVoice}
              hint="Supports keyboard arrows, Enter, Escape, and Malayalam/English search."
              options={[
                {
                  value: "ml-meera-rj",
                  label: "Meera — കൊച്ചി RJ Expressive",
                  description: "Warm conversational Malayalam + Manglish delivery",
                  badge: "ML",
                  keywords: "malayalam rj expressive",
                },
                {
                  value: "ml-arun-news",
                  label: "Arun — Standard Announcement",
                  description: "Clear neutral Malayalam broadcast voice",
                  badge: "ML",
                  keywords: "malayalam news announcement",
                },
                {
                  value: "en-ria-drive",
                  label: "Ria — Morning Drive Host",
                  description: "Upbeat Indian-English RJ presentation",
                  badge: "EN",
                  keywords: "english rj upbeat",
                },
                {
                  value: "en-dev-promo",
                  label: "Dev — Commercial Promo",
                  description: "Crisp promotional read for station ads",
                  badge: "EN",
                  keywords: "english ad promo",
                },
              ]}
            />
            <Dropdown
              label="Custom Dropdown (Search Disabled)"
              searchable={false}
              value={selectedMode}
              onChange={setSelectedMode}
              hint="Set searchable={false} for short fixed option lists."
              options={[
                { value: "rj", label: "RJ Expressive Mode", description: "Natural radio energy" },
                { value: "announcement", label: "Standard Announcement", description: "Formal & steady pace" },
              ]}
            />
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-300">
                Calendar Date Range Picker
              </span>
              <DateRangePicker value={demoRange} onChange={setDemoRange} size="md" />
              <p className="text-[11px] text-zinc-500">
                Selected: {demoRange.startDate} to {demoRange.endDate}
              </p>
            </div>
          </CardContent>
          <CardFooter>
            <Button variant="ghost">Reset</Button>
            <Button leftIcon={<Check className="h-3.5 w-3.5" />}>Save Draft</Button>
          </CardFooter>
        </Card>

        {/* 6. Data Table & Pagination */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>DataTable & Pagination Components</CardTitle>
              <CardDescription>
                Sortable columns, built-in pagination + rows-per-page, loading skeletons, and empty-state fallback.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant={tableMode === "data" ? "primary" : "outline"}
                onClick={() => setTableMode("data")}
              >
                Data
              </Button>
              <Button
                size="sm"
                variant={tableMode === "loading" ? "primary" : "outline"}
                onClick={() => setTableMode("loading")}
              >
                Loading Skeleton
              </Button>
              <Button
                size="sm"
                variant={tableMode === "empty" ? "primary" : "outline"}
                onClick={() => setTableMode("empty")}
              >
                Empty State
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <DataTable
              data={tableMode === "empty" ? [] : sampleScripts}
              loading={tableMode === "loading"}
              defaultPageSize={3}
              pageSizeOptions={[3, 5, 10]}
              itemLabel="scripts"
              rowKey={(row) => row.id}
              emptyTitle="No scripts match your filter"
              emptyDescription="Create a Malayalam or English script to populate the table."
              emptyAction={
                <Button size="sm" onClick={() => setTableMode("data")}>
                  Restore Sample Rows
                </Button>
              }
              onRowClick={(row) =>
                toast({
                  title: row.title,
                  description: `${row.program} • ${row.durationSec}s`,
                  variant: "info",
                })
              }
              columns={[
                {
                  key: "title",
                  header: "Script Title",
                  sortable: true,
                  sortValue: (row) => row.title,
                  render: (row) => (
                    <div>
                      <p className="malayalam-text font-medium text-zinc-100">{row.title}</p>
                      <p className="text-xs text-zinc-400">{row.program}</p>
                    </div>
                  ),
                },
                {
                  key: "language",
                  header: "Language",
                  sortable: true,
                  sortValue: (row) => row.language,
                  render: (row) => (
                    <Badge variant="brand">{row.language === "ml" ? "Malayalam" : "English"}</Badge>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  sortable: true,
                  sortValue: (row) => row.status,
                  render: (row) => (
                    <Badge variant={row.status} dot>
                      {row.status === "approved"
                        ? "Approved"
                        : row.status === "review"
                          ? "In Review"
                          : "Audio Generated"}
                    </Badge>
                  ),
                },
                {
                  key: "duration",
                  header: "Est. Duration",
                  align: "right",
                  sortable: true,
                  sortValue: (row) => row.durationSec,
                  render: (row) => <span className="font-mono text-xs tabular-nums text-zinc-400">{row.durationSec}s</span>,
                },
                {
                  key: "more",
                  header: "More",
                  align: "right",
                  render: (row) => (
                    <ActionMenu
                      items={[
                        {
                          id: "copy",
                          label: "Duplicate",
                          icon: <Copy className="h-3.5 w-3.5" />,
                          onClick: () =>
                            toast({ title: `Duplicated "${row.title}"`, variant: "info" }),
                        },
                        {
                          id: "archive",
                          label: "Archive",
                          icon: <Archive className="h-3.5 w-3.5" />,
                          dividerBefore: true,
                          onClick: () =>
                            toast({ title: `Archived "${row.title}"`, variant: "info" }),
                        },
                        {
                          id: "delete",
                          label: "Delete Permanently",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          variant: "danger",
                          onClick: () => setConfirmOpen(true),
                        },
                      ]}
                    />
                  ),
                },
              ]}
            />
            <div className="rounded-xl border border-white/[0.06] bg-[#16181D] px-4 py-3">
              <Pagination
                page={standalonePage}
                pageSize={standalonePageSize}
                totalItems={96}
                onPageChange={setStandalonePage}
                onPageSizeChange={(size) => {
                  setStandalonePageSize(size);
                  setStandalonePage(1);
                }}
                itemLabel="total items"
              />
            </div>
          </CardContent>
        </Card>

        {/* 7. Badges, Audio Preview & Empty State */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Workflow Status Badges & Audio Card</CardTitle>
              <CardDescription>Broadcast lifecycle states and inline preview player.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="draft" dot>Draft</Badge>
                <Badge variant="review" dot>In Review</Badge>
                <Badge variant="changes" dot>Changes Requested</Badge>
                <Badge variant="approved" dot>Approved</Badge>
                <Badge variant="generated" dot>Audio Generated</Badge>
                <Badge variant="failed" dot>Failed</Badge>
              </div>
              <AudioPreviewCard
                title="മോർണിംഗ് ഡ്രൈവ് — ട്രാഫിക് അപ്ഡേറ്റ്"
                programName="Kochi Morning Drive"
                language="ml"
                revisionLabel="Rev v2 • Approved"
                durationSeconds={42}
                voiceName="Meera (RJ Expressive)"
                onDownload={() =>
                  toast({
                    title: "Download ready",
                    description: "Audio streaming starts once TTS is connected.",
                    variant: "info",
                  })
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Empty State</CardTitle>
              <CardDescription>Consistent guidance when a station queue or library has no items.</CardDescription>
            </CardHeader>
            <CardContent>
              <EmptyState
                icon={<Mic className="h-5 w-5 text-zinc-400" />}
                title="No scripts in review queue"
                description="When RJs submit Malayalam or English scripts for approval, they will appear here."
                action={
                  <Button size="sm" leftIcon={<Radio className="h-3.5 w-3.5" />}>
                    Create First Script
                  </Button>
                }
              />
            </CardContent>
          </Card>
        </div>

        {/* 8. Metrics, Charts & Quota Meters */}
        <Card>
          <CardHeader>
            <CardTitle>Metrics, Charts & Quota Meters</CardTitle>
            <CardDescription>
              Interactive SVG trend bar chart, donut breakdown, KPI stat cards, and threshold meter bars.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <MetricStatCard
                label="Active Scripts"
                value={42}
                icon={<FileText className="h-4 w-4" />}
                badge={<Badge variant="approved">78% approved</Badge>}
                subtext="33 ready for Voice Studio"
              />
              <MetricStatCard
                label="Audio Takes"
                value={28}
                icon={<Headphones className="h-4 w-4" />}
                subtext="19m 40s on-air duration"
              />
              <MetricStatCard
                label="14d Activity"
                value={94}
                icon={<Activity className="h-4 w-4" />}
                subtext="61 AI drafts · 33 TTS takes"
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <MiniTrendChart
                  primaryLabel="AI Requests"
                  secondaryLabel="Audio Jobs"
                  data={[
                    { label: "12-15", primary: 4, secondary: 2, detail: "1:15" },
                    { label: "12-16", primary: 7, secondary: 4, detail: "2:40" },
                    { label: "12-17", primary: 5, secondary: 3, detail: "1:50" },
                    { label: "12-18", primary: 9, secondary: 6, detail: "3:12" },
                    { label: "12-19", primary: 6, secondary: 5, detail: "2:25" },
                    { label: "12-20", primary: 11, secondary: 8, detail: "4:08" },
                    { label: "12-21", primary: 8, secondary: 5, detail: "2:55" },
                  ]}
                />
              </div>

              <div className="space-y-4 lg:col-span-5">
                <DonutChart
                  centerLabel="Scripts"
                  segments={[
                    { key: "audio", label: "Audio Ready", value: 18, color: "#38bdf8" },
                    { key: "approved", label: "Approved", value: 12, color: "#34d399" },
                    { key: "review", label: "In Review", value: 7, color: "#fbbf24" },
                    { key: "draft", label: "Draft", value: 5, color: "#71717a" },
                  ]}
                />
                <div className="space-y-2 border-t border-white/[0.06] pt-3">
                  <MeterBar label="Monthly AI Quota" used={145} limit={500} />
                  <MeterBar label="Monthly TTS Seconds" used={1120} limit={1440} />
                </div>
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-4">
              <p className="mb-3 text-xs font-medium text-zinc-300">
                Ranked Horizontal Bar List (Voice IDs)
              </p>
              <HorizontalBarList
                items={[
                  {
                    key: "sobhana",
                    label: "Sobhana — Free Malayalam Neural",
                    sublabel: "ml-IN-SobhanaNeural",
                    value: 18,
                    valueLabel: "18 takes · 6:42",
                    badge: <Badge variant="brand">ML</Badge>,
                  },
                  {
                    key: "lares",
                    label: "Lares Studio — Bilingual",
                    sublabel: "c49ff855-c112-4eef-b524-9547bc3fcc9f",
                    value: 11,
                    valueLabel: "11 takes · 4:15",
                    badge: <Badge variant="brand">ML</Badge>,
                    colorClass: "bg-sky-400",
                  },
                ]}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Modal Demo */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule Show Template"
        description="Reusable Modal wrapper with header, body, and footer action slots."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setModalOpen(false);
                toast({ title: "Template saved", variant: "success" });
              }}
            >
              Save Template
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Template Name" placeholder="Evening RJ Link — Malayalam" />
          <Select
            label="Delivery Mode"
            options={[
              { value: "rj", label: "RJ Expressive" },
              { value: "announcement", label: "Standard Announcement" },
            ]}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmDelete}
        loading={confirmLoading}
        title="Archive this script?"
        description="Existing audio assets linked to prior approved revisions will remain preserved."
        confirmLabel="Archive Script"
        variant="danger"
      />

      {showOverlayLoader && <PageLoader overlay label="Syncing station audio assets..." />}
    </div>
  );
}
