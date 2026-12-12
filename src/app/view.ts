// Arcadia — the primary-view switch (ADR-0015).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Two renderers sit behind the ADR-0004 Renderer seam and the user picks between
// them: 'mundo' is the charismatic cozy-pixel terrarium (the new primary view);
// 'datos' is the original analytical Canvas2D renderer, preserved intact as a
// secondary lens. Both consume the SAME WorldReadModel — only presentation
// differs, so determinism is untouched.

export type RenderView = 'mundo' | 'datos';

export const DEFAULT_VIEW: RenderView = 'mundo';
