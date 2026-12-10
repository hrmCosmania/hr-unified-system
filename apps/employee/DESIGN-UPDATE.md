# HR Employee App — UI Redesign

## What changed

This update brings the existing Employee Self-Service app closer to the HR Unified System visual direction:

- Shared HR Unified System brand header across secondary screens.
- Navy / teal / white color system, updated surfaces, shadows, cards, fields, buttons and status styling.
- Redesigned fixed bottom navigation with a clearer active state and safe-area spacing.
- Refreshed home greeting, quick-menu tiles and HR experience banner.
- Refreshed attendance punch card while keeping the GPS-based punch flow.
- Updated leave balance cards with remaining-balance progress indicators.
- Updated employee profile hero card and section heading.
- Updated approval and login screen styling.

## Scope and behavior

The following existing functionality and data contracts were intentionally kept intact:

- Supabase session, authentication and RPC calls.
- Attendance GPS capture and server-side site validation.
- Shift, attendance, leave-balance and leave-day calculations.
- Leave / OT / attendance-adjustment request flows.
- Manager approval and request status flows.
- Existing database migrations and payroll engine files.

This ZIP only restyles screens and components that already exist in `apps/employee`. Payroll, performance, learning, career, welfare and notification-center mobile modules are not implemented as functioning screens in the supplied React app. Their Home tiles therefore remain marked as upcoming/disabled rather than presenting non-working actions as real features.

## Verification

- TypeScript / TSX syntax transpilation: passed for all 11 source files.
- CSS parsing: passed.
- Full `npm run build`: not confirmed. `npm ci` could not complete because npm registry access failed with DNS `EAI_AGAIN` in the execution environment.
- Existing `npm test`: could not run because the supplied archive omits `payroll/js/util.js`, which `apps/employee/tests/logic.test.ts` reads before testing `payroll/js/engine.js`.

When network access is available, run from `apps/employee`:

```bash
npm ci
npm run build
npm test
```
