alter table public.board_views drop constraint board_views_type_check;
alter table public.board_views add constraint board_views_type_check check (type = any (array['table','kanban','doc','calendar','gantt','report']));
