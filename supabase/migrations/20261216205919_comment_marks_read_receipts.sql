create policy comment_marks_select_seen on public.comment_marks
  for select to authenticated
  using (kind = 'read' and exists (select 1 from public.item_comments c where c.id = comment_marks.comment_id));
