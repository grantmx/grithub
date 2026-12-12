"use client";

// Loaded with next/dynamic from FundisaOrb, so the panel's code and its
// stylesheet (Tailwind, scoped to .fundisa-root) download only when a
// learner opens it (design.md §14, 2026-12-11).
import "fundisa-ui/styles.css";

export { FundisaPanel as default } from "fundisa-ui/panel";
