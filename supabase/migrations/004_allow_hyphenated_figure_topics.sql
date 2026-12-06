begin;

alter table public.course_figures
  drop constraint course_figures_topic_id_check,
  add constraint course_figures_topic_id_check
    check (topic_id ~ '^[a-z][a-z0-9_-]{0,79}$');

commit;
