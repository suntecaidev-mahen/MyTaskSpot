-- =============================================================================
-- MyTaskSpot · 009_priority_p3.sql
-- Adds the 4th priority level (P3 = Low). Run on its own, BEFORE 010.
-- (Postgres can't use a new enum value in the same script that adds it.)
-- Safe to re-run.
-- =============================================================================

alter type public.ticket_priority add value if not exists 'P3';
