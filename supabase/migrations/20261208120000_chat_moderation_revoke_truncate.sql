-- ARCHITECT: PostgREST TRUNCATE не отдаёт, но право лишнее (least privilege): клиент читает своё и не пишет.
-- Схема не меняется: отзывается только привилегия, поэтому database.types.ts не регенерируется.
revoke truncate on public.chat_moderation from authenticated;
