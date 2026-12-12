# `src/narrative/`

Reserved for the procedural narrative layer (ADR-0006): the event taxonomy and
ordered event log, the Tracery-like Spanish grammar expander, culturegen, and the
Director. **Empty in Phase 0** by design — the smoke world emits no events yet.

Per ADR-0001/0006, all Spanish prose lives behind this layer's grammar/strings
boundary; sim/engine code emits structured events and ids only, never Spanish
literals. Implementation begins in Phase 1 (event taxonomy + grammar v1).
