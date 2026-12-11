CREATE TABLE IF NOT EXISTS hammer_one.project_hours_task_links (
  hours_id text PRIMARY KEY REFERENCES hammer_one.project_hours(id),
  task_id text NOT NULL REFERENCES hammer_one.tasks(id)
);

CREATE INDEX IF NOT EXISTS project_hours_task_links_task ON hammer_one.project_hours_task_links(task_id);
