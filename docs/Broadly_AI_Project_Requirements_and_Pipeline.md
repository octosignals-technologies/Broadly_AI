# BROADLY AI

## Product Requirements & Development Pipeline

**Working product name:** Broadly AI\
**Product category:** AI-powered radio broadcasting and content
production platform\
**Positioning:** Broadcasting Intelligence\
**Tagline:** Create. Voice. Broadcast.\
**Document status:** Initial product definition --- technology stack
intentionally undecided\
**Version:** 0.1

------------------------------------------------------------------------

## 1. Product Overview

Broadly AI is a multi-tenant SaaS platform designed for radio stations
and their teams. It provides a shared workspace where radio jockeys
(RJs), producers, and station administrators can create or submit
scripts, review and approve content, convert approved scripts into
AI-generated audio, and organize the resulting audio assets.

The platform supports two primary content workflows:

1.  **AI-assisted script creation:** An RJ provides a topic, show
    context, language, duration, audience, and preferred presentation
    style. The system generates a draft that the RJ can review and edit.
2.  **Existing/manual script production:** An RJ or authorized team
    member writes or pastes an existing script into the platform and
    proceeds through the review and audio-production workflow.

The audio workflow supports both: - RJ-style presentation, with
expressive delivery suitable for radio segments. - Standard voice-over
or announcement delivery.

The initial language scope is **Malayalam and English** (with Malayalam as a primary regional language). The initial voice
experience uses existing, configurable AI voice presets. Custom voice
cloning is not part of the initial scope.

Broadly AI is initially planned as a **SaaS product serving multiple
radio stations**, with strict separation of each station's users,
content, settings, and audio assets.

------------------------------------------------------------------------

## 2. Product Vision and Goals

### Vision

Make radio content production easier and more consistent by bringing
script creation, editorial review, AI voice production, and content
organization into one station-focused workspace.

### Primary goals

-   Reduce the time required to prepare routine radio scripts.
-   Help RJs turn ideas and existing scripts into production-ready
    content.
-   Provide consistent, configurable voice output.
-   Support station-level review and approval before audio production.
-   Keep scripts, versions, generated audio, and production history
    organized.
-   Allow multiple radio stations to use the same SaaS platform without
    accessing one another's data.
-   Give platform operators visibility into tenants, usage, service
    health, and subscriptions.

### Non-goals for the initial release

-   Replacing a station's live broadcast automation or transmission
    system.
-   Automatically broadcasting generated audio without human approval.
-   Cloning real people's voices.
-   Automatically publishing content to external radio systems.
-   Building a full digital audio workstation (DAW).
-   Guaranteeing factual accuracy of AI-generated news or live
    information.

These can be considered in later phases after the core workflow is
reliable.

------------------------------------------------------------------------

## 3. Users, Organizations, and Access Model

Broadly AI uses a platform-level administration layer and station-level
workspaces.

### 3.1 Platform Admin

Responsible for the overall SaaS platform.

Responsibilities: - Create, activate, suspend, and manage radio
stations. - Manage subscription plans and platform-level limits. -
Configure available AI providers, models, and system defaults. - Manage
global voice catalog availability. - Monitor platform usage, background
jobs, and service health. - Review platform audit logs. - Manage support
and operational settings.

### 3.2 Station Admin

Responsible for one radio station's workspace.

Responsibilities: - Manage station profile, branding, and preferences. -
Invite, deactivate, and manage station members. - Assign roles and
permissions within the station. - Create and manage programs or shows. -
Configure station-approved voice presets and content templates. -
Review, approve, reject, or request changes to scripts. - Access station
scripts, generated audio, and usage history. - View station-level
activity and usage reports.

### 3.3 Radio Jockey (RJ)

The primary content creator.

Responsibilities: - Create a script using AI assistance. - Write, paste,
or upload an existing script. - Edit and save drafts. - Submit scripts
for review when approval is required. - View reviewer feedback and
update scripts. - Generate audio when permitted by station policy. -
Preview and download authorized audio. - Access own or assigned scripts
and production history.

### 3.4 Future roles

Potential roles for later releases: - **Producer:** Organizes show
content and coordinates RJs. - **Script Reviewer / Editor:** Reviews
scripts without full station administration rights. - **Content
Manager:** Manages approved content and audio libraries. - **Read-only
Auditor:** Views permitted records and activity history.

### 3.5 Tenant isolation

Every station-owned record must belong to a station. A user must only
access records permitted by their station membership and role.
Platform-level access must be explicitly controlled and audited.

Do not rely only on frontend hiding. Enforce tenant boundaries and
permissions in the backend for every relevant operation.

------------------------------------------------------------------------

## 4. Core Product Modules

### 4.1 Platform Administration

-   Platform overview dashboard.
-   Station directory and station lifecycle management.
-   Subscription and plan management.
-   AI provider and model configuration.
-   Global voice catalog management.
-   Usage and quota monitoring.
-   Background job and failure monitoring.
-   Audit and administrative activity logs.
-   Platform configuration and support tools.

### 4.2 Station Workspace

-   Station profile and branding.
-   Station members and invitations.
-   Role and permission management.
-   Programs, shows, and content categories.
-   Station script templates.
-   Approved voice presets.
-   Station-level generation settings and limits.
-   Script and audio library.
-   Usage and activity dashboard.

### 4.3 Script Workspace

A script should be treated as a managed content record, not merely a
text box.

Capabilities: - Create a script manually. - Generate a first draft using
AI. - Paste an existing script. - Support document upload where
practical. - Edit, save, duplicate, archive, and search scripts. -
Associate a script with a station program or show. - Record language,
topic, intended duration, content type, and creator. - Maintain
revisions or version history. - Display estimated reading duration. -
Support reviewer comments and change requests. - Track status and
ownership.

Suggested script types: - RJ links and talk segments. - Morning or
evening show segments. - News summaries. - Traffic and weather
announcements. - Event announcements. - Promotional and advertising
reads. - Station identifications and introductions. - Interviews and
question prompts. - Public service announcements.

### 4.4 AI Script Assistant

The assistant should help create and improve scripts while keeping the
RJ in control.

Potential input fields: - Topic or subject. - Program or show. -
Language. - Desired duration. - Target audience. - Presentation style or
tone. - Content type. - Key points that must be included. - Words,
names, brands, or phrases that must be preserved. - Optional reference
material supplied by the user.

Capabilities: - Generate an initial draft. - Rewrite or simplify
selected content. - Make a script more conversational. - Adjust energy,
formality, and presentation style. - Shorten or expand to a target
duration. - Translate or adapt between supported languages. - Generate
alternative openings and closings. - Generate multiple draft
variations. - Preserve important facts and user-provided details where
possible.

Important safeguards: - AI output must be labelled as a draft. - Users
must be able to inspect and edit the complete text. - Generated factual
claims must not be treated as verified. - News, traffic, weather,
emergency, medical, financial, and other time-sensitive or high-impact
content requires trusted source material and human verification. - Do
not silently invent current information. - Keep a record of the
model/provider used where appropriate.

### 4.5 Script Review and Approval

Suggested configurable workflow:

`Draft → Submitted for Review → In Review → Changes Requested → Resubmitted → Approved → Audio Generated → Archived`

Rules: - Station Admins or assigned reviewers can review submitted
scripts. - Reviewers can approve, reject, or request changes. - Feedback
should be attached to the relevant script or revision. - Editing an
approved script should create a new revision and may invalidate its
previous approval. - Stations may configure whether approval is
mandatory before audio generation. - Every status change should record
the actor and timestamp. - A user must not be able to approve their own
script if station policy prohibits it.

### 4.6 AI Voice Studio

Convert a script or approved script revision into audio.

Initial capabilities: - Choose from available preset AI voices. -
Preview voice samples. - Select Malayalam or English where supported by the voice. - Choose an RJ-style or standard announcement delivery mode. -
Configure supported voice controls such as speed, pitch, and expressive
style. - Generate audio as a background task. - Show generation progress
and status. - Preview generated audio in the browser. - Regenerate after
changing voice settings or script text. - Download supported audio
formats. - Keep generated audio linked to its source script revision and
voice configuration.

Voice settings must only show controls supported by the selected
provider and model. Do not present pitch, emotion, or other controls as
universally available.

### 4.7 Audio Library

-   List generated audio assets.
-   Search and filter by program, date, language, creator, and status.
-   Play audio in the browser.
-   Display duration, file format, creation date, and generation status.
-   Download authorized files.
-   Link each audio asset to its source script and revision.
-   Support archive and retention policies.
-   Prevent unauthorized cross-station access.
-   Track file storage and generation usage.

### 4.8 Programs and Shows

-   Create and manage station programs.
-   Store program descriptions and schedules.
-   Associate RJs with programs.
-   Organize scripts and audio by program.
-   Apply program-specific templates and voice defaults.
-   Allow future scheduling and broadcast handoff features.

### 4.9 Reports and Usage

Station-level reports: - Number of scripts created. - AI-generated
versus manually created scripts. - Scripts awaiting review. - Approved
scripts. - Number of audio generations. - Successful and failed
generation jobs. - Audio duration and storage usage. - Usage by RJ and
program, subject to station permissions.

Platform-level reports: - Active and suspended stations. - User and
station growth. - Generation volume. - Provider/model usage. - Storage
consumption. - Job failures and service health. - Subscription and quota
utilization.

------------------------------------------------------------------------

## 5. End-to-End Product Workflows

### Workflow A: AI-generated script

1.  RJ signs in and selects the station workspace.
2.  RJ opens the Script Workspace.
3.  RJ chooses **Generate with AI**.
4.  RJ enters the topic, language, show, target duration, tone,
    audience, and key points.
5.  The system validates the input and sends a generation request.
6.  AI returns a draft.
7.  RJ reviews, edits, and saves the script.
8.  RJ submits it for approval if station policy requires it.
9.  Reviewer approves the relevant revision or requests changes.
10. Once eligible, RJ opens the Voice Studio.
11. RJ selects a supported voice and delivery mode.
12. The system queues an audio-generation job.
13. RJ sees progress and receives the result when ready.
14. RJ previews the audio and downloads or archives it.
15. The script, revision, approval, voice configuration, and audio asset
    remain linked.

### Workflow B: Existing/manual script

1.  RJ opens the Script Workspace.
2.  RJ chooses **Create Manually** or pastes an existing script.
3.  RJ enters metadata such as title, language, program, and content
    type.
4.  RJ saves the script.
5.  RJ submits it for review if required.
6.  Reviewer approves or requests changes.
7.  RJ selects a voice and delivery mode.
8.  The system generates audio in the background.
9.  RJ previews and downloads the final audio.
10. The system stores the complete production history.

### Workflow C: Script revision after approval

1.  An authorized user edits an approved script.
2.  The system creates a new revision.
3.  The previous approved revision remains preserved.
4.  The new revision returns to the configured review state.
5.  Audio generated from the older revision remains linked to that older
    revision.
6.  The new revision must complete any required approval before new
    audio can be generated.

### Workflow D: Audio generation failure

1.  The user submits an audio-generation request.
2.  The system creates a job and returns a trackable job reference.
3.  The worker processes the request.
4.  If generation fails, the job records a safe error state.
5.  The user can view the failure and retry if permitted.
6.  Retries must not create uncontrolled duplicate jobs or duplicate
    charges.
7.  The system records provider usage and failure details for authorized
    administrators.

------------------------------------------------------------------------

## 6. Application Navigation and Screens

### Public / Authentication

-   Product landing page *(deferred — initial release starts at Sign In)*.
-   Sign in.
-   Password recovery.
-   Invitation acceptance.
-   Account profile and security settings.

### Platform Admin

-   Overview.
-   Radio Stations.
-   Station Details.
-   Users.
-   Subscription Plans.
-   AI Providers and Models.
-   Voice Catalog.
-   Usage and Analytics.
-   Job Monitoring.
-   Audit Logs.
-   Platform Settings.

### Station Admin

-   Station Dashboard.
-   Programs and Shows.
-   Team Members.
-   Roles and Permissions.
-   Script Templates.
-   Voice Presets.
-   Script Review Queue.
-   Script Library.
-   Audio Library.
-   Usage Reports.
-   Station Settings.

### RJ Workspace

-   RJ Dashboard.
-   Create Script.
-   AI Script Assistant.
-   Manual Script Editor.
-   My Scripts / Assigned Scripts.
-   Script Details and Revisions.
-   Review Feedback.
-   Voice Studio.
-   Audio Preview and Downloads.
-   My Production History.
-   Profile and Preferences.

The interface should be responsive, with the RJ script editor and audio
player usable on mobile devices as well as desktop.

------------------------------------------------------------------------

## 7. Business Rules and Product Requirements

1.  A station is an independent tenant.
2.  Station users must have an active membership to access that station.
3.  Every station-owned script, program, voice setting, and audio asset
    must be tenant-scoped.
4.  Role permissions must be checked on the server.
5.  Script generation and audio generation are separate operations.
6.  AI-generated scripts remain drafts until saved and reviewed
    according to station policy.
7.  Manual scripts must be supported without requiring AI generation.
8.  Approval requirements must be configurable by station.
9.  Audio generation must use a specific script revision.
10. A script edit must not silently change an already-generated audio
    asset.
11. Every generation request must have a traceable status and outcome.
12. Users must see only voice options compatible with the selected
    language and provider.
13. Provider credentials must never be exposed to the browser.
14. Audio access and download must be authorized.
15. Usage limits and subscription quotas must be enforced consistently.
16. Important actions must be recorded in audit history.
17. Deactivated users must not retain access through old sessions or
    tokens.
18. Deleting or archiving content must follow defined retention and
    recovery rules.
19. The platform must clearly distinguish generated, reviewed, and
    approved content.
20. Human review remains the final control before content is treated as
    broadcast-ready.

------------------------------------------------------------------------

## 8. Conceptual Data Model

This is a technology-independent starting point, not a finalized
database schema.

  Entity               Purpose
  -------------------- ------------------------------------------------------
  Platform User        Account that can access the platform
  Radio Station        Tenant organization
  Station Membership   Connects a user to a station and role
  Role                 Defines a set of permissions
  Permission           Defines an allowed action
  Subscription Plan    Defines commercial limits and entitlements
  Station Program      Represents a show or program
  Script               Main script record and metadata
  Script Revision      Immutable or preserved version of script content
  Script Review        Approval decision, reviewer feedback, and timestamps
  Script Template      Reusable structure for common content
  AI Provider          Configured AI service
  AI Model             Model available for a particular task
  Voice Preset         Configured voice and supported settings
  Generation Job       Tracks script or audio generation work
  Audio Asset          Generated audio file and metadata
  Usage Record         Tracks billable or quota-based consumption
  Audit Event          Records important user and system actions
  Notification         In-app alerts and workflow updates

### Important relationships

-   One station has many memberships, programs, scripts, and audio
    assets.
-   One user can belong to multiple stations with different roles.
-   One script can have many revisions.
-   One revision can have many review events and audio-generation
    attempts.
-   One audio asset must identify the exact script revision used.
-   One generation job belongs to the requesting user and the applicable
    station.
-   One voice preset may be globally available or station-configured,
    depending on permissions.
-   Usage records must be attributable to a station and, where
    appropriate, a user and provider.

------------------------------------------------------------------------

## 9. AI and Audio Provider Strategy

Keep AI integrations behind provider-independent service interfaces.
This reduces dependence on a single vendor and allows providers to be
replaced or added later.

### Script generation service

Responsibilities: - Accept structured script-generation requests. -
Apply station and program context. - Apply prompt templates and output
constraints. - Return structured draft content. - Handle provider errors
and timeouts. - Record provider/model metadata. - Apply usage limits and
cost controls.

### Text-to-speech service

Responsibilities: - Accept a script revision and voice configuration. -
Validate language and voice compatibility. - Submit generation
requests. - Track asynchronous job status. - Store generated audio
safely. - Return audio metadata and a playback/download reference. -
Handle provider failures and controlled retries.

### Audio processing service

Potential future responsibilities: - Convert supported audio formats. -
Normalize loudness. - Trim or detect silence. - Split long scripts into
segments. - Join approved segments. - Add station-approved intro/outro
assets. - Validate output duration and file integrity.

### Provider selection principles

Evaluate providers using: - Malayalam and English naturalness (including conversational Malayalam-English code-mixing). -
Pronunciation quality, especially names and local places. - RJ-style
expressive delivery. - Standard announcement quality. - Latency and
generation reliability. - Commercial usage and licensing rights. - Cost
per generated character, minute, or request. - Data privacy and
retention terms. - Availability of supported voice controls. - Export
format and audio quality.

Do not finalize a provider based only on a demo. Test representative
station scripts in both initial languages.

------------------------------------------------------------------------

## 10. Non-Functional Requirements

### Security

-   Secure authentication and session handling.
-   Server-side authorization and tenant isolation.
-   Protected provider credentials and secrets.
-   Secure file access and download authorization.
-   Rate limiting and abuse protection.
-   Audit logs for administrative and content approval actions.
-   Appropriate backup and recovery procedures.

### Reliability

-   Long-running AI tasks must not block normal application requests.
-   Background jobs must have clear states and controlled retries.
-   Failed jobs must be visible and diagnosable.
-   Avoid duplicate generation on repeated submissions.
-   Provide safe handling of provider outages.

### Performance

-   Normal navigation and editing should remain responsive.
-   Script and audio generation should run asynchronously.
-   Large audio files should use appropriate file delivery and storage
    strategies.
-   Search and library views should support pagination and filtering.

### Scalability

-   Support multiple stations and growing user counts.
-   Allow AI providers and workers to scale independently.
-   Separate application data from large media storage.
-   Apply station quotas and operational limits.

### Accessibility and usability

-   Responsive desktop and mobile layouts.
-   Clear status labels and validation feedback.
-   Keyboard-friendly script editing and navigation.
-   Accessible audio player controls.
-   Clear indication of AI-generated content and approval state.

### Observability

-   Structured application logs.
-   Generation job tracking.
-   Provider latency and failure metrics.
-   Storage and usage monitoring.
-   Operational alerts for critical failures.

------------------------------------------------------------------------

## 11. Development Pipeline

The project should be developed in controlled phases. Each phase should
produce a usable and testable result before the next phase expands the
scope.

### Phase 0 --- Product Discovery and Validation

Tasks: - Confirm target radio-station workflows. - Interview a small
number of RJs and station administrators. - Collect sample Malayalam and
English scripts. - Identify common program types and content formats. -
Define expected audio quality and duration. - Test candidate TTS voices
using real scripts. - Confirm commercial usage rights and provider
costs. - Finalize initial roles, permissions, and station approval
rules.

Deliverables: - Approved product requirements. - User journeys. -
Initial feature backlog. - AI/TTS provider evaluation. - MVP acceptance
criteria.

**Exit criteria:** The core user workflows and initial provider
feasibility are understood.

### Phase 1 --- UX and Product Design

Tasks: - Establish product identity and design system. - Design platform
admin screens. - Design station workspace. - Design RJ dashboard and
script editor. - Design script review screens. - Design Voice Studio and
audio library. - Define responsive behavior. - Prototype the primary
user journeys.

Deliverables: - Navigation map. - Wireframes and high-fidelity
screens. - Reusable UI component inventory. - Clickable workflow
prototype. - UX review notes.

**Exit criteria:** A user can understand and navigate the proposed
workflow in the prototype.

### Phase 2 --- Foundation and Access Control

Tasks: - Set up project structure and environments. - Implement
authentication and account management. - Implement station creation and
lifecycle. - Implement station memberships. - Implement role and
permission enforcement. - Establish tenant isolation. - Implement
station profile and settings. - Add audit events for important
actions. - Add basic platform and station dashboards.

Deliverables: - Working authentication. - Platform Admin workspace. -
Station Admin workspace. - Station membership and permission system. -
Tenant isolation tests.

**Exit criteria:** Multiple test stations can use the application
without cross-tenant data access.

### Phase 3 --- Script Management

Tasks: - Build script creation and editing. - Support manual script
input and paste. - Implement script metadata. - Implement programs and
shows. - Implement script search and filtering. - Implement saving,
duplication, and archiving. - Implement script revisions. - Add
estimated reading duration. - Add initial script templates.

Deliverables: - Functional manual script workflow. - Script library. -
Program management. - Revision history.

**Exit criteria:** An RJ can create, edit, save, find, and manage
scripts without AI.

### Phase 4 --- AI Script Assistant

Tasks: - Implement provider-independent LLM integration. - Build
structured generation inputs. - Add Malayalam and English generation
support. - Add content-type and program templates. - Add tone and
duration controls. - Add rewrite, shorten, expand, and alternative-draft
actions. - Add provider error handling and usage tracking. - Clearly
label generated text as a draft.

Deliverables: - AI Script Assistant. - Configurable generation
templates. - Generation history and usage records. - Quality evaluation
set for Malayalam and English.

**Exit criteria:** RJs can generate and edit useful drafts, with
acceptable language quality and clear limitations.

### Phase 5 --- Review and Approval Workflow

Tasks: - Implement script submission. - Implement reviewer queue. -
Implement approve, reject, and request-changes actions. - Implement
review comments. - Implement approval history. - Enforce station
approval policy. - Handle revisions after approval. - Add notifications
for workflow changes.

Deliverables: - Complete review workflow. - Permission checks. - Review
and revision history. - Notification events.

**Exit criteria:** A station can reliably review and approve a specific
script revision.

### Phase 6 --- AI Voice Studio

Tasks: - Integrate the selected TTS provider or providers. - Build voice
catalog and preview experience. - Implement language and voice
compatibility checks. - Add RJ-style and standard announcement modes
where supported. - Add supported voice controls. - Build asynchronous
generation jobs. - Implement progress and failure states. - Store
generated audio and metadata. - Add browser playback and downloads. -
Link each output to the exact script revision.

Deliverables: - Functional Voice Studio. - Background generation
pipeline. - Audio preview and download. - Generation history. - Provider
usage tracking.

**Exit criteria:** An authorized user can turn an eligible script
revision into playable, downloadable audio and trace it back to its
source.

### Phase 7 --- Audio Library and Reporting

Tasks: - Build audio search and filtering. - Organize assets by program
and date. - Add duration, format, and creator metadata. - Add station
usage reports. - Add platform usage reports. - Add storage and quota
monitoring. - Add exportable reports where required.

Deliverables: - Audio Library. - Station analytics. - Platform
analytics. - Usage and quota views.

**Exit criteria:** Users and administrators can find content and
understand their usage.

### Phase 8 --- Quality Assurance and Security

Tasks: - Test all role and permission combinations. - Test cross-station
access attempts. - Test Malayalam and English script quality. - Test
pronunciation and audio quality. - Test long scripts and provider
timeouts. - Test job retries and duplicate requests. - Test file access
and download authorization. - Test mobile layouts and browser audio
playback. - Test backups and recovery. - Review AI provider licenses and
privacy terms.

Deliverables: - QA test report. - Security review. - Performance and
reliability findings. - Resolved release-blocking issues.

**Exit criteria:** No known release-blocking security, data-isolation,
or core-workflow defects remain.

### Phase 9 --- Pilot and Production Launch

Tasks: - Onboard a small number of pilot stations. - Import agreed
sample templates and voice presets. - Train station administrators and
RJs. - Monitor generation quality, usage, and failures. - Collect
feedback. - Fix high-priority usability issues. - Finalize subscription
and support processes. - Launch the initial SaaS release.

Deliverables: - Pilot feedback report. - Production deployment. - User
onboarding material. - Support and incident process. - Initial release
notes.

**Exit criteria:** Pilot stations can complete the end-to-end workflow
reliably and the platform is operationally ready.

------------------------------------------------------------------------

## 12. MVP Scope and Release Priorities

### Must have for MVP

-   Platform Admin.
-   Station creation and management.
-   Station Admin and RJ roles.
-   Multi-tenant data isolation.
-   Manual script creation and editing.
-   AI script generation.
-   Initial Malayalam and English support.
-   Script revision history.
-   Configurable review and approval.
-   Preset AI voices.
-   RJ-style and standard audio modes where supported.
-   Background audio generation.
-   Audio preview and download.
-   Script and audio history.
-   Basic usage tracking.

### Should have

-   Program and show management.
-   Script templates.
-   Voice sample previews.
-   Rewrite, shorten, and expand tools.
-   Reviewer comments and notifications.
-   Usage dashboards.
-   Audio format options.
-   Station branding.

### Could have later

-   Custom voice cloning with explicit consent.
-   Pronunciation dictionaries.
-   Advanced audio processing.
-   Intro/outro mixing.
-   Broadcast scheduling.
-   External broadcast automation integrations.
-   News research with verified sources.
-   Advanced analytics.
-   Mobile application.
-   Additional languages.

### Not in initial MVP

-   Fully autonomous live broadcasting.
-   Unreviewed AI news broadcasting.
-   Unauthorized voice cloning.
-   Full multitrack audio editing.

------------------------------------------------------------------------

## 13. Key Risks and Mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Weak Malayalam pronunciation        Evaluate real Malayalam and
                                      Manglish scripts before choosing a
                                      provider

  Robotic or unsuitable RJ delivery   Test expressive delivery and offer
                                      standard voice as a separate mode

  Incorrect AI-generated facts        Require source material and human
                                      verification for factual content

  Provider outage                     Use job states, controlled retries,
                                      and provider abstraction

  Unexpected AI costs                 Apply quotas, usage tracking, and
                                      station-level limits

  Cross-station data exposure         Enforce tenant scope in every
                                      backend operation and test it

  Confusion between revisions and     Link every audio asset to an exact
  audio                               script revision

  Unauthorized voice use              Start with licensed preset voices;
                                      require explicit consent for future
                                      cloning

  Large media storage growth          Define retention, storage limits,
                                      and lifecycle policies
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 14. Initial Acceptance Criteria

The MVP should not be considered complete until all of the following can
be demonstrated:

1.  Platform Admin can create and manage two or more independent
    stations.
2.  Each station can manage its own members.
3.  A user cannot access another station's records without explicit
    authorization.
4.  An RJ can create and save a manual script.
5.  An RJ can request an AI-generated script in Malayalam or English.
6.  An RJ can edit and save an AI-generated draft.
7.  A station can configure whether script approval is required.
8.  An authorized reviewer can approve or request changes to a specific
    revision.
9.  An authorized user can select a compatible preset voice.
10. The system can generate audio asynchronously.
11. Users can monitor generation status and understand failures.
12. Authorized users can preview and download generated audio.
13. Each audio asset identifies its source script revision and voice
    configuration.
14. Station users can view their own station's script and audio history.
15. Usage is recorded sufficiently to support quotas and future billing.
16. Important administrative and approval actions are auditable.

------------------------------------------------------------------------

## 15. Decisions Still to Be Finalized

The following decisions are intentionally open. They should be resolved
during discovery and technical planning, not assumed in this document.

-   Frontend framework.
-   Backend framework and service boundaries.
-   Database and data-access approach.
-   Authentication strategy.
-   AI script-generation provider and model.
-   TTS provider and model.
-   Whether AI processing is external, self-hosted, or hybrid.
-   Background job and queue technology.
-   Audio and document storage.
-   Hosting and deployment approach.
-   Subscription and payment provider.
-   Notification channels.
-   Backup, retention, and recovery policies.
-   Initial commercial plans and usage limits.

### Product decisions currently established

  Decision               Current direction
  ---------------------- ----------------------------------------------
  Product name           Broadly AI (working name)
  Product category       AI radio broadcasting and content production
  Business model         Multi-tenant SaaS
  Primary users          Platform Admin, Station Admin, RJ
  Initial languages      Malayalam and English
  Script input           AI-generated and manual/existing scripts
  Audio output           RJ-style and standard announcement voice
  Voice selection        Existing preset AI voices
  Custom voice cloning   Future consideration, not MVP
  Approval               Station-configurable workflow
  Broadcast automation   Future consideration, not MVP

------------------------------------------------------------------------

## 16. Recommended Next Steps

1.  Validate the workflows with at least one real radio station or RJ.
2.  Collect representative Malayalam and English scripts.
3.  Test a shortlist of script-generation and TTS providers.
4.  Finalize the MVP feature list and acceptance criteria.
5.  Create the UX wireframes and navigation structure.
6.  Compare technology stacks only after the functional requirements are
    stable.
7.  Prepare the database design, API contract, and implementation
    backlog.
8.  Build the foundation before integrating AI generation.
9.  Pilot the full script-to-audio workflow.
10. Launch the SaaS MVP and expand based on station feedback.

------------------------------------------------------------------------

**Document note:** This document defines the product, workflows,
requirements, and delivery pipeline. It does not prescribe a technology
stack. Technical choices should be evaluated separately against cost,
language quality, scalability, maintainability, privacy, and deployment
constraints.
