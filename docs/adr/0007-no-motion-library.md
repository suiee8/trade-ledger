# ADR 0007: Use browser APIs for interface motion

Status: accepted, with implementation notes updated for the current shell

## Context

The original decision covered KPI count-up, loading states, and chart entry effects. The shell now also includes a wordmark flip and animated social links.

## Decision

Use CSS for the shell and loading effects and React hooks for count-up. The browser draws the pointer using CSS cursor styles. Shell effects have reduced-motion alternatives. See the [accessibility notes](../accessibility.md).

## Consequences

- No additional runtime dependency, which keeps the license list short.
- More complex choreography (page transitions, shared-element moves) would need Motion or the View Transitions API. Add it when a screen needs that behaviour, with a new license entry.
