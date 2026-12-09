---
phase: 3
plan: 6
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/wants/WantFormPanel.tsx
  - frontend/src/components/wants/WantCard.tsx
  - frontend/src/components/wants/WantsView.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "WantFormPanel supports creating and editing wants with category presets (Grooming & Style, Books, Tech & Gear, Experiences, Home & Environment, General + custom), estimated cost & currency, priority (high/medium/low), 'why I want it' note, cooling-off date with quick +7d/+14d/+30d presets, optional linked reward goal (reward_goal_id), pillar, and status."
    - "WantCard clearly renders category, cost, priority badge, 'why I want it', cooling-off countdown or 'Cooling-Off Complete / Ready' indicator, linked reward goal status ('Unlocked' vs 'In Progress'), and 1-click status transitions."
    - "WantsView provides summary metrics (active wants, ready-to-buy count, total wishlist cost, acquired count), status/category/priority/ready-only filtering, and full Wants CRUD orchestration."
  artifacts:
    - "frontend/src/components/wants/WantFormPanel.tsx implements create/edit want form."
    - "frontend/src/components/wants/WantCard.tsx implements want card with cooling-off countdown and goal-reward loop."
    - "frontend/src/components/wants/WantsView.tsx implements Intentional Wants / Wishlist view."
  key_links:
    - "WantFormPanel links reward_goal_id to Goals loaded in App state."
    - "WantCard renders is_cooling_off_complete, cooling_off_days_left, is_reward_unlocked, and is_ready_to_buy computed by backend."
---

# Plan 3.6: Intentional Wants / Wishlist Tracker UI (`REQ-09`)

## Objective
Build the modular **Intentional Wants / Wishlist** UI under `frontend/src/components/wants/` (`WantFormPanel.tsx`, `WantCard.tsx`, `WantsView.tsx`) to track deliberate purchases with categories (*Grooming & Style*, *Books*, *Tech & Gear*, *Experiences*, etc.), price/cost, priority (`high`, `medium`, `low`), *"why I want it"*, cooling-off countdowns (`cooling_off_date`), optional linked reward goals (`reward_goal_id`), and status lifecycle (`waiting`, `approved`, `purchased`, `archived`).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/HabitsView.tsx

## Tasks

<task type="auto">
  <name>Create frontend/src/components/wants/WantFormPanel.tsx with category presets, cooling-off quick buttons, and reward goal linker</name>
  <files>
    frontend/src/components/wants/WantFormPanel.tsx
  </files>
  <action>
    Create `frontend/src/components/wants/WantFormPanel.tsx` for creating and editing intentional wishlist items.

    Steps:
    1. Export `WANT_CATEGORY_PRESETS` (`"Grooming & Style"`, `"Books"`, `"Tech & Gear"`, `"Experiences"`, `"Home & Environment"`, `"General"`), `WantFormState`, `createInitialWantFormState(todayDate)`, `wantToFormState(want)`, and `WantFormPanel`.
    2. Form fields:
       - `title` (required, max 200).
       - `category` combo/select + custom category text input (so preset chips like *Grooming & Style*, *Books*, *Tech & Gear*, *Experiences* work in 1 click AND custom categories work seamlessly).
       - `estimated_cost` (number `>= 0`, step `0.01`, optional) + `currency` (`USD`, `EUR`, `GBP`, `INR`, `CAD`, `AUD`, or custom 1..10).
       - `priority` segmented buttons (`high`, `medium`, `low`).
       - `status` select (`waiting` = Cooling Off / Want, `approved` = Saved For / Ready, `purchased` = Acquired, `archived` = Skipped).
       - `cooling_off_date` date input (`YYYY-MM-DD`) + 1-click preset chips (`+7d`, `+14d`, `+30d`, `Clear`) relative to `todayDate`!
       - `reward_goal_id` select listing Goals (`active` and `completed` goals with status hint).
       - `pillar_id` select (Life Pillars).
       - `why_note` textarea (`"Why I want it — what real value does this add?"`, max 1000).
    3. Clean inline validation for non-negative cost before submitting to parent `onSubmit`.

    AVOID: Hardcoding only fixed categories without allowing user-typed categories, or defaulting `cooling_off_date` to an invalid date string.
    USE: Clean date arithmetic helper in local time (`getLocalDateIso`) for `+7d` / `+14d` / `+30d` buttons.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    WantFormPanel.tsx compiles cleanly under strict TypeScript and provides category presets, cooling-off presets, and reward goal selection.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/wants/WantCard.tsx with cooling-off indicator, goal reward status, and quick status actions</name>
  <files>
    frontend/src/components/wants/WantCard.tsx
  </files>
  <action>
    Create `frontend/src/components/wants/WantCard.tsx` displaying each wishlist item with clear intention, cooling-off countdown, and goal-reward state.

    Steps:
    1. Header & Metadata:
       - Title, priority badge (`high` rose, `medium` amber, `low` slate), category pill, Life Pillar color chip, and formatted cost (`currency` + `estimated_cost` in `tabular-nums`).
       - Status pill (`waiting` = "Cooling Off / Want", `approved` = "Saved For / Ready", `purchased` = "Acquired", `archived` = "Skipped").
       - Highlight ring when `isFocused` is true (navigated from SuggestionBar).
    2. Cooling-Off & Ready-to-Buy Indicator:
       - If `cooling_off_date` is set and `status` is `'waiting'` or `'approved'`:
         - When `cooling_off_days_left > 0`: amber/slate countdown pill `"Cooling off: {cooling_off_days_left}d left (until {cooling_off_date})"`.
         - When `is_cooling_off_complete`: emerald pill `"Cooling-off ended · Ready to decide"`.
       - If `is_ready_to_buy`: clear emerald `"Ready to Acquire"` indicator!
    3. *"Why I Want It"* & Linked Reward Goal:
       - Quote/note block rendering `want.why_note` cleanly.
       - If `want.reward_goal_title`: show reward pill with `Target`/`Gift` icon:
         - Emerald `"Reward Unlocked: {title}"` if `want.is_reward_unlocked`
         - Slate `"Linked Reward Goal: {title} ({status})"` otherwise.
    4. Quick Actions:
       - Status transition buttons tailored to current status:
         - When `waiting`: `"Move to Saved For"` (`approved`), `"Mark Acquired"` (`purchased`), `"Skip"` (`archived`).
         - When `approved`: `"Mark Acquired"` (`purchased`), `"Back to Waiting"` (`waiting`), `"Skip"` (`archived`).
         - When `purchased` or `archived`: `"Reopen Want"` (`waiting`).
       - Edit and 2-step Confirm Delete buttons.

    AVOID: Displaying `waiting` / `archived` raw enum strings without clear human labels; AVOID allowing accidental 1-click delete without confirmation.
    USE: Clear intention-driven labels, `tabular-nums`, and accessible controls.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    WantCard.tsx compiles cleanly and renders priority, cost, why_note, cooling-off countdown/ready indicator, linked goal reward status, and quick transitions.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/wants/WantsView.tsx with metrics strip, filters, and CRUD handlers</name>
  <files>
    frontend/src/components/wants/WantsView.tsx
  </files>
  <action>
    Create `frontend/src/components/wants/WantsView.tsx` as the main Intentional Wants / Wishlist section component.

    Steps:
    1. Export `WantsViewProps`:
       - `wants: Want[]`, `summary: WantsSummary | null`, `pillars: Pillar[]`, `goals: Goal[]`, `loading: boolean`, `todayDate: string`
       - `focusedWantId?: number | null`, `onClearFocusedWant?: () => void`
       - `onRefresh: () => Promise<void> | void`
       - `onCreateWant: (payload: WantCreate) => Promise<void>`
       - `onUpdateWant: (id: number, patch: WantUpdate) => Promise<void>`
       - `onDeleteWant: (id: number) => Promise<void>`
    2. Top 4-Card Summary Strip (`grid gap-3 sm:grid-cols-2 xl:grid-cols-4`):
       - **Active Wishlist** (`waiting + approved` count + `waiting` cooling off)
       - **Ready to Acquire** (`ready_count` whose cooling-off & goal conditions are satisfied)
       - **Active Total Cost** (`active_estimated_cost` formatted cleanly in `tabular-nums`)
       - **Acquired / Mindful Skips** (`purchased` count + `archived` skipped count)
    3. Filters & Controls Bar:
       - Status tabs with counts: `Active (Want & Saved)`, `Want / Cooling Off` (`waiting`), `Saved For / Ready` (`approved`), `Acquired` (`purchased`), `Skipped` (`archived`), `All` (`all`).
       - Category filter pills (dynamically merged from `WANT_CATEGORY_PRESETS` and any custom categories present in `wants`).
       - Priority filter (`all`, `high`, `medium`, `low`), `"Ready Now"` toggle chip (`is_ready_to_buy`), search input (`title`, `category`, `why_note`), Refresh button, and `"Add Want"` CTA.
       - Inline error alert banner (`role="alert"`).
    4. Render `WantFormPanel` for create/edit and `WantCard` grid/list (with helpful zero-state copy encouraging cooling-off periods).

    AVOID: Mixing currencies blindly in the cost sum without clarity (display currency note or sum cleanly with `tabular-nums`, noting multi-currency if mixed).
    USE: `useMemo` filtering and `WantFormPanel` + `WantCard`.
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    WantsView.tsx, WantCard.tsx, and WantFormPanel.tsx compile cleanly and Vite builds the bundle with zero TypeScript errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `WantsView` supports categories, cost, priority, "why I want it", cooling-off target date countdown/ready indicator, linked reward goal, and full status lifecycle.
- [ ] Quick status transitions and 2-step delete confirmation work smoothly.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck && npm --prefix frontend run build` exits 0
