-- The "Block the owner account" demo blocks an owner account and uses rate-limit buckets on its own site. Two
-- visitors running it at the same time would see each other's block. At most one run of it may be in progress:
-- a second start is refused with "busy" until the first ends. Runs left "running" by a crash are closed first.
update demo_runs set status = 'failed', finished_at = now() where scenario = 'ban' and status = 'running';
create unique index if not exists demo_runs_one_ban on demo_runs (scenario) where scenario = 'ban' and status = 'running';
